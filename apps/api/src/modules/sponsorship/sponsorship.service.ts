import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Asset, AuditLog, OutboxEvent, SponsorshipAdvertiser, SponsorshipCampaign, SponsorshipCreative, SponsorshipDelivery, SponsorshipInvoice, SponsorshipPlacement, withWorkspaceContext } from '@adverse/database';
import { AdvertiserStatusDto, CampaignStatusDto, CreateAdvertiserDto, CreateCampaignDto, CreateCreativeDto, CreateDeliveryDto, CreateInvoiceDto, CreatePlacementDto, DeliveryStatusDto, InvoiceStatusDto, PlacementStatusDto, ReviewCreativeDto } from './dto/sponsorship.dto';

const TRANSITIONS: Record<string, Record<string, string[]>> = {
  advertiser: { draft: ['active', 'archived'], active: ['archived'], archived: [] },
  campaign: { draft: ['active', 'paused', 'cancelled'], active: ['paused', 'completed', 'cancelled'], paused: ['active', 'completed', 'cancelled'], completed: [], cancelled: [] },
  placement: { draft: ['available', 'booked', 'cancelled'], available: ['booked', 'cancelled'], booked: ['delivered', 'cancelled'], delivered: [], cancelled: [] },
  creative: { draft: ['approved', 'rejected'], pending_review: ['approved', 'rejected'], approved: [], rejected: [] },
  delivery: { scheduled: ['delivered', 'verified', 'disputed'], delivered: ['verified', 'disputed'], verified: [], disputed: [] },
  invoice: { draft: ['issued', 'void'], issued: ['paid', 'void'], paid: [], void: [] },
};

@Injectable()
export class SponsorshipService {
  constructor(private readonly dataSource: DataSource) {}

  private async emit(m: any, workspaceId: string, actorId: string | undefined, action: string, resourceType: string, resourceId: string, metadata: Record<string, unknown>) {
    await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action, resourceType, resourceId, metadata: metadata as any });
    await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: action, aggregateType: resourceType, aggregateId: resourceId, payload: { workspaceId, ...metadata } } as any);
  }

  private assertTransition(kind: keyof typeof TRANSITIONS, from: string, to: string) {
    if (from === to) throw new BadRequestException(`Already in status ${to}`);
    if (!(TRANSITIONS[kind][from] ?? []).includes(to)) throw new BadRequestException(`Invalid ${kind} status transition: ${from} -> ${to}`);
  }

  private conflict(err: unknown): never {
    const code = (err as { code?: string; driverError?: { code?: string } })?.driverError?.code ?? (err as { code?: string })?.code;
    if (code === '23505') throw new ConflictException('Duplicate sponsorship record');
    throw err;
  }

  listAdvertisers(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(SponsorshipAdvertiser).find({ where: { workspaceId } as any, order: { createdAt: 'DESC' } }));
  }

  async createAdvertiser(workspaceId: string, dto: CreateAdvertiserDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      try {
        const row = await m.getRepository(SponsorshipAdvertiser).save({
          workspaceId, name: dto.name, slug: dto.slug, contactEmail: dto.contactEmail ?? null,
          status: 'draft', metadata: dto.metadata ?? {},
        });
        await this.emit(m, workspaceId, actorId, 'sponsorship.advertiser_created', 'sponsorship_advertiser', row.id, { slug: row.slug });
        return row;
      } catch (err) { this.conflict(err); }
    });
  }

  async updateAdvertiserStatus(workspaceId: string, id: string, dto: AdvertiserStatusDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(SponsorshipAdvertiser);
      const row = await repo.findOne({ where: { id, workspaceId } as any });
      if (!row) throw new NotFoundException('Sponsorship advertiser not found');
      this.assertTransition('advertiser', row.status, dto.status);
      const from = row.status;
      row.status = dto.status;
      const saved = await repo.save(row);
      await this.emit(m, workspaceId, actorId, 'sponsorship.advertiser_status_changed', 'sponsorship_advertiser', id, { from, to: dto.status });
      return saved;
    });
  }

  listCampaigns(workspaceId: string, advertiserId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(SponsorshipCampaign).find({ where: { workspaceId, ...(advertiserId ? { advertiserId } : {}) } as any, order: { createdAt: 'DESC' } }));
  }

  async createCampaign(workspaceId: string, dto: CreateCampaignDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const advertiser = await m.getRepository(SponsorshipAdvertiser).findOne({ where: { id: dto.advertiserId, workspaceId } as any });
      if (!advertiser) throw new NotFoundException('Sponsorship advertiser not found');
      if (dto.startsAt && dto.endsAt && new Date(dto.endsAt) < new Date(dto.startsAt)) throw new BadRequestException('endsAt must be after startsAt');
      try {
        const row = await m.getRepository(SponsorshipCampaign).save({
          workspaceId, advertiserId: advertiser.id, name: dto.name, slug: dto.slug,
          status: 'draft', budgetAmount: dto.budgetAmount ?? '0.00', currency: dto.currency ?? 'USD',
          startsAt: dto.startsAt ? new Date(dto.startsAt) : null, endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
          metadata: dto.metadata ?? {},
        });
        await this.emit(m, workspaceId, actorId, 'sponsorship.campaign_created', 'sponsorship_campaign', row.id, { advertiserId: advertiser.id, slug: row.slug });
        return row;
      } catch (err) { this.conflict(err); }
    });
  }

  async updateCampaignStatus(workspaceId: string, id: string, dto: CampaignStatusDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(SponsorshipCampaign);
      const row = await repo.findOne({ where: { id, workspaceId } as any });
      if (!row) throw new NotFoundException('Sponsorship campaign not found');
      this.assertTransition('campaign', row.status, dto.status);
      if (dto.status === 'active') {
        const advertiser = await m.getRepository(SponsorshipAdvertiser).findOne({ where: { id: row.advertiserId, workspaceId } as any });
        if (!advertiser || advertiser.status !== 'active') throw new BadRequestException('Advertiser must be active to activate a campaign');
      }
      const from = row.status;
      row.status = dto.status;
      const saved = await repo.save(row);
      await this.emit(m, workspaceId, actorId, 'sponsorship.campaign_status_changed', 'sponsorship_campaign', id, { from, to: dto.status });
      return saved;
    });
  }

  listPlacements(workspaceId: string, campaignId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(SponsorshipPlacement).find({ where: { workspaceId, ...(campaignId ? { campaignId } : {}) } as any, order: { createdAt: 'DESC' } }));
  }

  async createPlacement(workspaceId: string, dto: CreatePlacementDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const campaign = await m.getRepository(SponsorshipCampaign).findOne({ where: { id: dto.campaignId, workspaceId } as any });
      if (!campaign) throw new NotFoundException('Sponsorship campaign not found');
      if (dto.assetId) {
        const asset = await m.getRepository(Asset).findOne({ where: { id: dto.assetId, workspaceId } as any });
        if (!asset) throw new NotFoundException('Asset not found');
      }
      const status = dto.status ?? 'draft';
      if (status === 'available' && campaign.status !== 'active') throw new BadRequestException('Campaign must be active to publish placements');
      try {
        const row = await m.getRepository(SponsorshipPlacement).save({
          workspaceId, campaignId: campaign.id, assetId: dto.assetId ?? null, name: dto.name,
          slotKey: dto.slotKey, format: dto.format, rateAmount: dto.rateAmount ?? '0.00',
          currency: dto.currency ?? 'USD', status, metadata: dto.metadata ?? {},
        });
        await this.emit(m, workspaceId, actorId, 'sponsorship.placement_created', 'sponsorship_placement', row.id, { campaignId: campaign.id, slotKey: row.slotKey });
        return row;
      } catch (err) { this.conflict(err); }
    });
  }

  async updatePlacementStatus(workspaceId: string, id: string, dto: PlacementStatusDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(SponsorshipPlacement);
      const row = await repo.findOne({ where: { id, workspaceId } as any });
      if (!row) throw new NotFoundException('Sponsorship placement not found');
      this.assertTransition('placement', row.status, dto.status);
      if (['available', 'booked'].includes(dto.status)) {
        const campaign = await m.getRepository(SponsorshipCampaign).findOne({ where: { id: row.campaignId, workspaceId } as any });
        if (!campaign || campaign.status !== 'active') throw new BadRequestException('Campaign must be active');
      }
      const from = row.status;
      row.status = dto.status;
      const saved = await repo.save(row);
      await this.emit(m, workspaceId, actorId, 'sponsorship.placement_status_changed', 'sponsorship_placement', id, { from, to: dto.status });
      return saved;
    });
  }

  listCreatives(workspaceId: string, campaignId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(SponsorshipCreative).find({ where: { workspaceId, ...(campaignId ? { campaignId } : {}) } as any, order: { createdAt: 'DESC' } }));
  }

  async createCreative(workspaceId: string, dto: CreateCreativeDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const campaign = await m.getRepository(SponsorshipCampaign).findOne({ where: { id: dto.campaignId, workspaceId } as any });
      if (!campaign) throw new NotFoundException('Sponsorship campaign not found');
      if (dto.placementId) {
        const placement = await m.getRepository(SponsorshipPlacement).findOne({ where: { id: dto.placementId, workspaceId, campaignId: campaign.id } as any });
        if (!placement) throw new NotFoundException('Sponsorship placement not found');
      }
      const row = await m.getRepository(SponsorshipCreative).save({
        workspaceId, campaignId: campaign.id, placementId: dto.placementId ?? null,
        name: dto.name, assetUrl: dto.assetUrl, format: dto.format, status: 'pending_review', metadata: dto.metadata ?? {},
      });
      await this.emit(m, workspaceId, actorId, 'sponsorship.creative_created', 'sponsorship_creative', row.id, { campaignId: campaign.id });
      return row;
    });
  }

  async reviewCreative(workspaceId: string, id: string, dto: ReviewCreativeDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(SponsorshipCreative);
      const row = await repo.findOne({ where: { id, workspaceId } as any });
      if (!row) throw new NotFoundException('Sponsorship creative not found');
      this.assertTransition('creative', row.status, dto.status);
      const from = row.status;
      row.status = dto.status;
      const saved = await repo.save(row);
      await this.emit(m, workspaceId, actorId, 'sponsorship.creative_reviewed', 'sponsorship_creative', id, { from, to: dto.status, note: dto.note ?? null });
      return saved;
    });
  }

  listDeliveries(workspaceId: string, placementId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(SponsorshipDelivery).find({ where: { workspaceId, ...(placementId ? { placementId } : {}) } as any, order: { createdAt: 'DESC' } }));
  }

  async createDelivery(workspaceId: string, dto: CreateDeliveryDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const placement = await m.getRepository(SponsorshipPlacement).findOne({ where: { id: dto.placementId, workspaceId } as any });
      if (!placement) throw new NotFoundException('Sponsorship placement not found');
      if (!['booked', 'delivered'].includes(placement.status)) throw new BadRequestException('Placement must be booked before delivery');
      const creative = await m.getRepository(SponsorshipCreative).findOne({ where: { id: dto.creativeId, workspaceId } as any });
      if (!creative) throw new NotFoundException('Sponsorship creative not found');
      if (creative.status !== 'approved' || creative.campaignId !== placement.campaignId) {
        throw new BadRequestException('Creative must be approved for the same campaign');
      }
      const impressions = dto.impressions ?? 0;
      const clicks = dto.clicks ?? 0;
      if (clicks > impressions) throw new BadRequestException('clicks cannot exceed impressions');
      const row = await m.getRepository(SponsorshipDelivery).save({
        workspaceId, placementId: placement.id, creativeId: creative.id,
        deliveredAt: dto.deliveredAt ? new Date(dto.deliveredAt) : new Date(),
        impressions: String(impressions), clicks: String(clicks), status: 'scheduled',
        proof: dto.proof ?? {}, metadata: dto.metadata ?? {},
      });
      await this.emit(m, workspaceId, actorId, 'sponsorship.delivery_created', 'sponsorship_delivery', row.id, { placementId: placement.id, creativeId: creative.id });
      return row;
    });
  }

  async updateDeliveryStatus(workspaceId: string, id: string, dto: DeliveryStatusDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(SponsorshipDelivery);
      const row = await repo.findOne({ where: { id, workspaceId } as any });
      if (!row) throw new NotFoundException('Sponsorship delivery not found');
      this.assertTransition('delivery', row.status, dto.status);
      const from = row.status;
      row.status = dto.status;
      const saved = await repo.save(row);
      await this.emit(m, workspaceId, actorId, 'sponsorship.delivery_status_changed', 'sponsorship_delivery', id, { from, to: dto.status, note: dto.note ?? null });
      return saved;
    });
  }

  listInvoices(workspaceId: string, campaignId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(SponsorshipInvoice).find({ where: { workspaceId, ...(campaignId ? { campaignId } : {}) } as any, order: { createdAt: 'DESC' } }));
  }

  async createInvoice(workspaceId: string, dto: CreateInvoiceDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const campaign = await m.getRepository(SponsorshipCampaign).findOne({ where: { id: dto.campaignId, workspaceId } as any });
      if (!campaign) throw new NotFoundException('Sponsorship campaign not found');
      if (!Number(dto.amount) || Number(dto.amount) <= 0) throw new BadRequestException('amount must be greater than zero');
      try {
        const row = await m.getRepository(SponsorshipInvoice).save({
          workspaceId, campaignId: campaign.id, invoiceNumber: dto.invoiceNumber,
          amount: dto.amount, currency: dto.currency ?? 'USD', status: 'draft',
          dueAt: dto.dueAt ? new Date(dto.dueAt) : null, metadata: dto.metadata ?? {},
        });
        await this.emit(m, workspaceId, actorId, 'sponsorship.invoice_created', 'sponsorship_invoice', row.id, { campaignId: campaign.id, invoiceNumber: row.invoiceNumber });
        return row;
      } catch (err) { this.conflict(err); }
    });
  }

  async updateInvoiceStatus(workspaceId: string, id: string, dto: InvoiceStatusDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(SponsorshipInvoice);
      const row = await repo.findOne({ where: { id, workspaceId } as any });
      if (!row) throw new NotFoundException('Sponsorship invoice not found');
      this.assertTransition('invoice', row.status, dto.status);
      const from = row.status;
      row.status = dto.status;
      if (dto.status === 'issued') row.issuedAt = new Date();
      if (dto.status === 'paid') row.paidAt = new Date();
      const saved = await repo.save(row);
      await this.emit(m, workspaceId, actorId, 'sponsorship.invoice_status_changed', 'sponsorship_invoice', id, { from, to: dto.status, amount: row.amount });
      return saved;
    });
  }
}
