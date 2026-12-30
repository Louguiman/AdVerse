import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditLog, LeadDispute, LeadEvent, LeadRecipient, OutboxEvent, withWorkspaceContext } from '@adverse/database';
import { CreateLeadEventDto, CreateRecipientDto, LeadTransitionDto, RecipientConsentDto, ResolveDisputeDto } from './dto/leads.dto';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TRANSITIONS: Record<string, string[]> = {
  received: ['validated', 'rejected'],
  validated: ['qualified', 'rejected'],
  qualified: ['accepted', 'rejected'],
  accepted: ['disputed'],
  disputed: ['accepted', 'rejected'],
};

@Injectable()
export class LeadsService {
  constructor(private readonly dataSource: DataSource) {}

  private async emit(m: any, workspaceId: string, actorId: string | undefined, action: string, resourceType: string, resourceId: string, metadata: Record<string, unknown>) {
    await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action, resourceType, resourceId, metadata: metadata as any });
    await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: action, aggregateType: resourceType, aggregateId: resourceId, payload: { workspaceId, ...metadata } } as any);
  }

  private conflict(err: unknown): never {
    const code = (err as { code?: string; driverError?: { code?: string } })?.driverError?.code ?? (err as { code?: string })?.code;
    if (code === '23505') throw new ConflictException('Lead recipient already exists');
    throw err;
  }

  listRecipients(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(LeadRecipient).find({ where: { workspaceId } as any, order: { createdAt: 'DESC' } }));
  }

  async createRecipient(workspaceId: string, dto: CreateRecipientDto, actorId?: string) {
    const email = dto.email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(email)) throw new BadRequestException('Invalid email address');
    const retentionUntil = new Date(dto.retentionUntil);
    if (Number.isNaN(retentionUntil.getTime()) || retentionUntil <= new Date()) throw new BadRequestException('retentionUntil must be in the future');
    const consentStatus = dto.consentStatus ?? 'none';
    if (consentStatus === 'granted' && (!dto.consentSource || !dto.consentAt)) {
      throw new BadRequestException('consentSource and consentAt are required when consent is granted');
    }
    if (dto.consentExpiresAt && new Date(dto.consentExpiresAt) <= new Date()) {
      throw new BadRequestException('consentExpiresAt must be in the future');
    }
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      try {
        const row = await m.getRepository(LeadRecipient).save({
          workspaceId, email, name: dto.name ?? null, phone: dto.phone ?? null,
          consentStatus, consentSource: dto.consentSource ?? null,
          consentAt: dto.consentAt ? new Date(dto.consentAt) : null,
          consentExpiresAt: dto.consentExpiresAt ? new Date(dto.consentExpiresAt) : null,
          retentionUntil, status: 'active', metadata: dto.metadata ?? {},
        });
        await this.emit(m, workspaceId, actorId, 'leads.recipient_created', 'lead_recipient', row.id, { consentStatus, retentionUntil: retentionUntil.toISOString() });
        return row;
      } catch (err) { this.conflict(err); }
    });
  }

  async updateRecipientConsent(workspaceId: string, id: string, dto: RecipientConsentDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(LeadRecipient);
      const row = await repo.findOne({ where: { id, workspaceId } as any });
      if (!row) throw new NotFoundException('Lead recipient not found');
      if (dto.consentStatus === 'granted' && (!dto.consentSource || !row.consentAt)) {
        throw new BadRequestException('consentSource and consentAt are required when granting consent');
      }
      if (dto.consentExpiresAt && new Date(dto.consentExpiresAt) <= new Date()) {
        throw new BadRequestException('consentExpiresAt must be in the future');
      }
      row.consentStatus = dto.consentStatus;
      row.consentSource = dto.consentSource ?? row.consentSource;
      row.consentAt = dto.consentStatus === 'granted' ? new Date() : row.consentAt;
      row.consentExpiresAt = dto.consentExpiresAt ? new Date(dto.consentExpiresAt) : (dto.consentStatus === 'withdrawn' ? null : row.consentExpiresAt);
      row.status = dto.consentStatus === 'withdrawn' ? 'suppressed' : 'active';
      const saved = await repo.save(row);
      await this.emit(m, workspaceId, actorId, 'leads.recipient_consent_changed', 'lead_recipient', id, { consentStatus: row.consentStatus, status: row.status });
      return saved;
    });
  }

  async sweepRetention(workspaceId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(LeadRecipient);
      const due = await repo.find({ where: { workspaceId, status: 'active' } as any });
      const now = new Date();
      let suppressed = 0;
      for (const row of due) {
        if (new Date(row.retentionUntil) > now) continue;
        row.status = 'suppressed';
        await repo.save(row);
        await this.emit(m, workspaceId, actorId, 'leads.recipient_retention_expired', 'lead_recipient', row.id, { retentionUntil: row.retentionUntil });
        suppressed++;
      }
      return { suppressed };
    });
  }

  listEvents(workspaceId: string, recipientId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(LeadEvent).find({ where: { workspaceId, ...(recipientId ? { recipientId } : {}) } as any, order: { createdAt: 'DESC' } }));
  }

  async createEvent(workspaceId: string, dto: CreateLeadEventDto, actorId?: string) {
    const occurredAt = dto.occurredAt ? new Date(dto.occurredAt) : new Date();
    if (Number.isNaN(occurredAt.getTime()) || occurredAt > new Date(Date.now() + 60_000)) {
      throw new BadRequestException('occurredAt cannot be in the future');
    }
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const recipient = await m.getRepository(LeadRecipient).findOne({ where: { id: dto.recipientId, workspaceId } as any });
      if (!recipient) throw new NotFoundException('Lead recipient not found');
      const now = new Date();
      const errors: string[] = [];
      if (recipient.status !== 'active') errors.push('recipient is not active');
      if (recipient.consentStatus !== 'granted') errors.push('consent is not granted');
      if (!recipient.consentAt) errors.push('consent timestamp missing');
      if (recipient.consentExpiresAt && new Date(recipient.consentExpiresAt) <= now) errors.push('consent expired');
      if (new Date(recipient.retentionUntil) <= now) errors.push('retention expired');
      const row = await m.getRepository(LeadEvent).save({
        workspaceId, recipientId: recipient.id, eventType: dto.eventType,
        sourceUrl: dto.sourceUrl ?? null, campaignRef: dto.campaignRef ?? null,
        payload: dto.payload ?? {}, occurredAt,
        status: errors.length ? 'rejected' : 'received', validationErrors: errors,
        retentionUntil: recipient.retentionUntil, metadata: dto.metadata ?? {},
      });
      await this.emit(m, workspaceId, actorId, 'leads.event_created', 'lead_event', row.id, { recipientId: recipient.id, status: row.status, errors });
      return row;
    });
  }

  async transitionEvent(workspaceId: string, id: string, dto: LeadTransitionDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(LeadEvent);
      const row = await repo.findOne({ where: { id, workspaceId } as any });
      if (!row) throw new NotFoundException('Lead event not found');
      if (dto.status === row.status) throw new BadRequestException(`Already in status ${dto.status}`);
      if (!(TRANSITIONS[row.status] ?? []).includes(dto.status)) {
        throw new BadRequestException(`Invalid lead transition: ${row.status} -> ${dto.status}`);
      }
      const from = row.status;
      row.status = dto.status;
      const saved = await repo.save(row);
      if (dto.status === 'disputed') {
        if (!dto.reason?.trim()) throw new BadRequestException('reason is required to dispute a lead');
        const dispute = await m.getRepository(LeadDispute).save({
          workspaceId, leadEventId: row.id, reason: dto.reason.trim(), status: 'open', createdBy: actorId ?? null,
        });
        await this.emit(m, workspaceId, actorId, 'leads.dispute_opened', 'lead_dispute', dispute.id, { leadEventId: row.id, reason: dispute.reason });
      }
      await this.emit(m, workspaceId, actorId, 'leads.event_transitioned', 'lead_event', id, { from, to: dto.status });
      return saved;
    });
  }

  listDisputes(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(LeadDispute).find({ where: { workspaceId } as any, order: { createdAt: 'DESC' } }));
  }

  async resolveDispute(workspaceId: string, id: string, dto: ResolveDisputeDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(LeadDispute);
      const row = await repo.findOne({ where: { id, workspaceId } as any });
      if (!row) throw new NotFoundException('Lead dispute not found');
      if (row.status !== 'open') throw new BadRequestException('Dispute is already resolved');
      row.status = dto.status;
      row.resolutionNote = dto.resolutionNote ?? null;
      row.resolvedBy = actorId ?? null;
      row.resolvedAt = new Date();
      const saved = await repo.save(row);
      const eventRepo = m.getRepository(LeadEvent);
      const lead = await eventRepo.findOne({ where: { id: row.leadEventId, workspaceId } as any });
      if (lead) {
        lead.status = dto.status === 'upheld' ? 'rejected' : 'accepted';
        await eventRepo.save(lead);
      }
      await this.emit(m, workspaceId, actorId, 'leads.dispute_resolved', 'lead_dispute', id, { status: dto.status, leadEventId: row.leadEventId });
      return saved;
    });
  }
}
