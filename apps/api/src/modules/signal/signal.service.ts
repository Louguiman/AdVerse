import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Opportunity, OpportunitySignal, OutboxEvent, Signal, SignalSource, withWorkspaceContext } from '@adverse/database';
import { CreateSignalSourceDto } from './dto/create-signal-source.dto';
import { CreateSignalDto } from './dto/create-signal.dto';
import { ConvertSignalDto } from './dto/convert-signal.dto';
import { validateSignalSourceConfig } from '../intelligence/source-config';

@Injectable()
export class SignalService {
  constructor(private readonly dataSource: DataSource) {}

  listSources(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(SignalSource).find({ order: { createdAt: 'DESC' } }));
  }

  createSource(workspaceId: string, dto: CreateSignalSourceDto) {
    const config = validateSignalSourceConfig(dto.type, dto.config);
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      return m.getRepository(SignalSource).save({ workspaceId, key: dto.key, name: dto.name, type: dto.type, config, isEnabled: dto.isEnabled ?? true });
    });
  }

  list(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(Signal).find({ order: { observedAt: 'DESC' }, take: 200 }));
  }

  async get(workspaceId: string, id: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const row = await m.getRepository(Signal).findOne({ where: { id } });
      if (!row) throw new NotFoundException('Signal not found');
      return row;
    });
  }

  create(workspaceId: string, dto: CreateSignalDto) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const row = await m.getRepository(Signal).save({
        workspaceId, sourceId: dto.sourceId ?? null, topicId: dto.topicId ?? null,
        signalType: dto.signalType, title: dto.title, externalRef: dto.externalRef ?? null,
        observedAt: new Date(dto.observedAt), payload: dto.payload ?? {},
      });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'signal.collected', aggregateType: 'signal', aggregateId: row.id, payload: { signalId: row.id, signalType: row.signalType } });
      return row;
    });
  }

  async convert(workspaceId: string, signalId: string, dto: ConvertSignalDto, actorId?: string) {
    if (!workspaceId) throw new BadRequestException('x-workspace-id is required');
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const signal = await m.getRepository(Signal).findOne({ where: { id: signalId, workspaceId } });
      if (!signal) throw new NotFoundException('Signal not found');
      if (((signal.payload ?? {}) as any).archivedAt) throw new BadRequestException('Signal is archived');
      const opp = await m.getRepository(Opportunity).save({
        workspaceId, topicId: signal.topicId, title: dto.title, slug: dto.slug,
        summary: dto.summary ?? signal.title, proposition: dto.summary ?? signal.title,
        market: dto.market ?? null, language: dto.language ?? 'en', createdBy: actorId ?? null,
      });
      await m.getRepository(OpportunitySignal).save({ workspaceId, opportunityId: opp.id, signalId, relationship: 'origin', explanation: 'Converted from signal' });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'signal.converted', aggregateType: 'signal', aggregateId: signalId, payload: { signalId, opportunityId: opp.id } });
      return { opportunity: opp };
    });
  }

  async archive(workspaceId: string, signalId: string, reason?: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const signal = await m.getRepository(Signal).findOne({ where: { id: signalId, workspaceId } });
      if (!signal) throw new NotFoundException('Signal not found');
      const payload = { ...(signal.payload ?? {}), archivedAt: new Date().toISOString(), archivedReason: reason ?? null, archivedBy: actorId ?? null };
      await m.getRepository(Signal).update({ id: signalId, workspaceId }, { payload: payload as any } as any);
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'signal.archived', aggregateType: 'signal', aggregateId: signalId, payload: { signalId, reason: (reason ?? null) as any } });
      return { ...signal, payload };
    });
  }
}
