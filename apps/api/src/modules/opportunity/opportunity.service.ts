import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Asset, AssetType, AuditLog, CompetitorObservation, LaunchProposal, MarketEstimate, Opportunity, OpportunityEvidence, OpportunityReview, OpportunityScore, OpportunityStatus, OutboxEvent, Signal, assessEvidenceFreshness, computeEvidenceConfidence, computeEvidenceContentHash, withWorkspaceContext } from '@adverse/database';
import { CreateMarketEstimateDto } from './dto/create-market-estimate.dto';
import { CreateCompetitorObservationDto } from './dto/create-competitor-observation.dto';
import { CreateLaunchProposalDto } from './dto/create-launch-proposal.dto';
import { CreateEvidenceDto } from './dto/create-evidence.dto';
import { ImportEvidenceDto } from './dto/import-evidence.dto';
import { CreateReviewDto } from './dto/create-review.dto';
import { findOptionsForPagination, type ResolvedPagination } from '../../common/pagination/pagination';
import { CreateOpportunityDto } from './dto/create-opportunity.dto';
import { ScoreOpportunityDto } from './dto/score-opportunity.dto';
import { LaunchOpportunityDto } from './dto/launch-opportunity.dto';
import { assertValidEvidenceExpiry, validateEvidenceDraft } from './evidence-policy';
import { EVIDENCE_EXPORT_FORMAT, EVIDENCE_EXPORT_MAX_ITEMS, EVIDENCE_EXPORT_VERSION, buildEvidenceExportItem, toImportEvidenceDraft } from './evidence-export';

function n(v: number): string {
  return v.toFixed(2);
}

@Injectable()
export class OpportunityService {
  constructor(private readonly dataSource: DataSource) {}

  async list(workspaceId: string, pagination: ResolvedPagination) {
    if (!workspaceId) throw new BadRequestException('x-workspace-id is required');
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      return manager.getRepository(Opportunity).findAndCount({
        where: { workspaceId },
        ...findOptionsForPagination(pagination),
      });
    });
  }

  async get(workspaceId: string, opportunityId: string) {
    if (!workspaceId) throw new BadRequestException('x-workspace-id is required');
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      const opp = await manager.getRepository(Opportunity).findOne({ where: { id: opportunityId, workspaceId } });
      if (!opp) throw new NotFoundException('Opportunity not found');
      const [scores, evidence, reviews] = await Promise.all([
        manager.getRepository(OpportunityScore).find({ where: { opportunityId, workspaceId }, order: { createdAt: 'DESC' }, take: 10 }),
        manager.getRepository(OpportunityEvidence).find({ where: { opportunityId, workspaceId }, order: { createdAt: 'DESC' }, take: 50 }),
        manager.getRepository(OpportunityReview).find({ where: { opportunityId, workspaceId }, order: { createdAt: 'DESC' }, take: 20 }),
      ]);
      return {
        ...opp,
        scores,
        evidence: evidence.map((row) => ({ ...row, freshness: assessEvidenceFreshness({ observedAt: row.observedAt, expiresAt: row.expiresAt }) })),
        reviews,
      };
    });
  }

  async listScores(workspaceId: string, opportunityId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      await this.requireOpportunity(manager, workspaceId, opportunityId);
      return manager.getRepository(OpportunityScore).find({ where: { opportunityId, workspaceId }, order: { createdAt: 'DESC' } });
    });
  }

  async addEvidence(workspaceId: string, opportunityId: string, dto: CreateEvidenceDto) {
    validateEvidenceDraft(dto);
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      await this.requireOpportunity(manager, workspaceId, opportunityId);
      let signal: Signal | null = null;
      if (dto.signalId) {
        signal = await manager.getRepository(Signal).findOne({ where: { id: dto.signalId, workspaceId } });
        if (!signal) throw new NotFoundException('Signal not found');
      }
      return this.insertEvidence(manager, workspaceId, opportunityId, { dto, signal, origin: signal ? 'signal' : 'manual' });
    });
  }

  async exportEvidence(workspaceId: string, opportunityId: string, actorId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (manager) => {
      await this.requireOpportunity(manager, workspaceId, opportunityId);
      const [rows, total] = await manager.getRepository(OpportunityEvidence).findAndCount({
        where: { opportunityId, workspaceId },
        order: { createdAt: 'ASC', id: 'ASC' },
        take: EVIDENCE_EXPORT_MAX_ITEMS,
      });
      const metadata: Record<string, unknown> = { count: rows.length, total };
      await manager.getRepository(AuditLog).insert({ workspaceId, actorId, action: 'opportunity.evidence_exported', resourceType: 'opportunity', resourceId: opportunityId, metadata: metadata as any });
      return {
        format: EVIDENCE_EXPORT_FORMAT,
        version: EVIDENCE_EXPORT_VERSION,
        exportedAt: new Date().toISOString(),
        workspaceId,
        opportunityId,
        count: rows.length,
        total,
        truncated: total > rows.length,
        evidence: rows.map(buildEvidenceExportItem),
      };
    });
  }

  async importEvidence(workspaceId: string, opportunityId: string, actorId: string, dto: ImportEvidenceDto) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (manager) => {
      await this.requireOpportunity(manager, workspaceId, opportunityId);
      const results: Array<{ index: number; status: 'imported' | 'deduped' | 'skipped'; evidenceId: string | null; contentHash: string | null; reason: string | null }> = [];
      let imported = 0;
      let deduped = 0;
      let skipped = 0;
      for (let index = 0; index < dto.evidence.length; index++) {
        const item = dto.evidence[index];
        const draft = toImportEvidenceDraft(item);
        try {
          validateEvidenceDraft(draft);
        } catch (err) {
          skipped++;
          results.push({ index, status: 'skipped', evidenceId: null, contentHash: null, reason: err instanceof Error ? err.message : 'invalid evidence' });
          continue;
        }
        let signal: Signal | null = null;
        if (item.signalId) {
          signal = await manager.getRepository(Signal).findOne({ where: { id: item.signalId, workspaceId } });
        }
        const sourcePayload = item.payload ?? {};
        const saved = await this.insertEvidence(manager, workspaceId, opportunityId, {
          dto: draft,
          signal,
          origin: 'import',
          provenanceExtra: {
            sourceWorkspaceId: dto.workspaceId ?? null,
            sourceOpportunityId: dto.opportunityId ?? null,
            sourceSignalId: item.signalId ?? null,
            sourceProvenance: sourcePayload.provenance ?? null,
            importedBy: actorId,
          },
        });
        if (saved.deduped) deduped++; else imported++;
        results.push({ index, status: saved.deduped ? 'deduped' : 'imported', evidenceId: saved.id, contentHash: saved.contentHash, reason: null });
      }
      const metadata: Record<string, unknown> = { imported, deduped, skipped, batchSize: dto.evidence.length };
      await manager.getRepository(AuditLog).insert({ workspaceId, actorId, action: 'opportunity.evidence_imported', resourceType: 'opportunity', resourceId: opportunityId, metadata: metadata as any });
      return { imported, deduped, skipped, batchSize: dto.evidence.length, results };
    });
  }

  private async insertEvidence(
    manager: EntityManager,
    workspaceId: string,
    opportunityId: string,
    input: {
      dto: CreateEvidenceDto;
      signal: Signal | null;
      origin: 'signal' | 'manual' | 'import';
      provenanceExtra?: Record<string, unknown>;
    },
  ): Promise<OpportunityEvidence & { deduped: boolean }> {
    const { dto, signal, origin } = input;
    const draft = validateEvidenceDraft(dto);
    const signalPayload: Record<string, unknown> = signal?.payload ?? {};
    const signalSourceUrl = typeof signalPayload.sourceUrl === 'string' && signalPayload.sourceUrl.trim() ? signalPayload.sourceUrl : null;
    const signalProvider = typeof signalPayload.provider === 'string' && signalPayload.provider.trim() ? signalPayload.provider : null;
    const sourceUrl = draft.sourceUrl ?? signalSourceUrl;
    const sourceName = dto.sourceName ?? signalProvider;
    const observedAt = dto.observedAt || !signal ? draft.observedAt : new Date(signal.observedAt);
    assertValidEvidenceExpiry(draft.expiresAt, observedAt);
    const contentHash = draft.contentHash ?? computeEvidenceContentHash({ evidenceType: dto.evidenceType, claim: dto.claim, sourceUrl, sourceName });

    await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`evidence:${workspaceId}:${opportunityId}:${contentHash}`]);
    const existingRows = (await manager.query(
      `SELECT id FROM opportunity_evidence WHERE workspace_id=$1 AND opportunity_id=$2 AND content_hash=$3 AND (expires_at IS NULL OR expires_at > now()) ORDER BY created_at DESC LIMIT 1`,
      [workspaceId, opportunityId, contentHash],
    )) as Array<{ id: string }>;
    if (existingRows[0]) {
      const existing = await manager.getRepository(OpportunityEvidence).findOne({ where: { id: existingRows[0].id, workspaceId, opportunityId } });
      if (existing) return { ...existing, deduped: true };
    }

    const provenance: Record<string, unknown> = {
      origin,
      signalId: signal?.id ?? null,
      sourceId: signal?.sourceId ?? null,
      provider: signalProvider,
      ...(input.provenanceExtra ?? {}),
    };
    const evidencePayload: Record<string, unknown> = { ...(dto.payload ?? {}), claim: dto.claim, provenance };
    const row = await manager.getRepository(OpportunityEvidence).save({
      workspaceId, opportunityId,
      signalId: signal?.id ?? null,
      evidenceType: dto.evidenceType,
      title: dto.title ?? dto.claim.trim().slice(0, 255),
      sourceUrl,
      sourceName,
      excerpt: dto.excerpt ?? dto.claim,
      contentHash,
      verificationStatus: draft.verificationStatus,
      observedAt,
      expiresAt: draft.expiresAt,
      payload: evidencePayload as any,
    });
    const eventPayload: Record<string, unknown> = { opportunityId, evidenceId: row.id, evidenceType: row.evidenceType, contentHash, ...(row.signalId ? { signalId: row.signalId } : {}) };
    await manager.getRepository(OutboxEvent).insert({
      workspaceId, eventType: 'opportunity.evidence_added', aggregateType: 'opportunity', aggregateId: opportunityId,
      payload: eventPayload as any,
    });
    return { ...row, deduped: false };
  }

  async listEvidence(workspaceId: string, opportunityId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      await this.requireOpportunity(manager, workspaceId, opportunityId);
      const rows = await manager.getRepository(OpportunityEvidence).find({ where: { opportunityId, workspaceId }, order: { createdAt: 'DESC' } });
      return rows.map((row) => ({ ...row, freshness: assessEvidenceFreshness({ observedAt: row.observedAt, expiresAt: row.expiresAt }) }));
    });
  }

  async addReview(workspaceId: string, opportunityId: string, dto: CreateReviewDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (manager) => {
      const opp = await this.requireOpportunity(manager, workspaceId, opportunityId);
      const review = await manager.getRepository(OpportunityReview).save({
        workspaceId, opportunityId, reviewerId: actorId ?? null,
        decision: dto.decision,
        notes: dto.rationale ?? null,
        scoreSnapshotId: dto.scoreSnapshotId ?? null,
        conditions: dto.conditions ?? {},
      });
      const statusMap: Record<string, OpportunityStatus> = {
        approved: OpportunityStatus.APPROVED,
        rejected: OpportunityStatus.REJECTED,
        under_review: OpportunityStatus.UNDER_REVIEW,
        needs_more_evidence: OpportunityStatus.ENRICHED,
      };
      const next = statusMap[dto.decision];
      if (next) {
        this.assertTransition(opp.status, next);
        await manager.getRepository(Opportunity).update({ id: opportunityId, workspaceId }, {
          status: next,
          approvedBy: dto.decision === 'approved' ? (actorId ?? null) : opp.approvedBy,
          approvedAt: dto.decision === 'approved' ? new Date() : opp.approvedAt,
        });
      }
      await manager.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'opportunity.reviewed', resourceType: 'opportunity', resourceId: opportunityId, metadata: { decision: dto.decision, reviewId: review.id, from: opp.status, to: next ?? opp.status } as any });
      await manager.getRepository(OutboxEvent).insert({
        workspaceId, eventType: 'opportunity.reviewed', aggregateType: 'opportunity', aggregateId: opportunityId,
        payload: { opportunityId, reviewId: review.id, decision: dto.decision },
      });
      return review;
    });
  }

  async listReviews(workspaceId: string, opportunityId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      await this.requireOpportunity(manager, workspaceId, opportunityId);
      return manager.getRepository(OpportunityReview).find({ where: { opportunityId, workspaceId }, order: { createdAt: 'DESC' } });
    });
  }


  async listEstimates(workspaceId: string, opportunityId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => { await this.requireOpportunity(m, workspaceId, opportunityId); return m.getRepository(MarketEstimate).find({ where: { opportunityId, workspaceId }, order: { createdAt: 'DESC' } }); });
  }
  async addEstimate(workspaceId: string, opportunityId: string, dto: CreateMarketEstimateDto) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      await this.requireOpportunity(m, workspaceId, opportunityId);
      const row = await m.getRepository(MarketEstimate).save({ workspaceId, opportunityId, metricKey: dto.metricKey, value: dto.value, unit: dto.unit, currencyCode: dto.currencyCode ?? null, scenario: dto.scenario, assumptions: dto.assumptions ?? {}, sourceEvidenceIds: dto.sourceEvidenceIds ?? [] });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType:'opportunity.estimate_added', aggregateType:'opportunity', aggregateId: opportunityId, payload:{ opportunityId, estimateId: row.id, metricKey: row.metricKey, scenario: row.scenario } });
      return row;
    });
  }
  async listCompetitors(workspaceId: string, opportunityId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => { await this.requireOpportunity(m, workspaceId, opportunityId); return m.getRepository(CompetitorObservation).find({ where: { opportunityId, workspaceId }, order: { observedAt: 'DESC' } }); });
  }
  async addCompetitor(workspaceId: string, opportunityId: string, dto: CreateCompetitorObservationDto) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      await this.requireOpportunity(m, workspaceId, opportunityId);
      const row = await m.getRepository(CompetitorObservation).save({ workspaceId, opportunityId, competitor: dto.competitor, competitorUrl: dto.competitorUrl ?? null, competitorType: dto.competitorType ?? 'unknown', pageUrl: dto.pageUrl ?? null, estimatedTraffic: dto.estimatedTraffic ?? null, contentDepthScore: dto.contentDepthScore ?? null, observedFeatures: dto.observedFeatures ?? [], observedAt: new Date(dto.observedAt), metrics: dto.metrics ?? {} });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType:'opportunity.competitor_observed', aggregateType:'opportunity', aggregateId: opportunityId, payload:{ opportunityId, competitorObservationId: row.id, competitor: row.competitor } });
      return row;
    });
  }
  private assertTransition(from: OpportunityStatus, to: OpportunityStatus) {
    const allowed: Record<string, OpportunityStatus[]> = {
      [OpportunityStatus.DISCOVERED]: [OpportunityStatus.ENRICHING, OpportunityStatus.ENRICHED, OpportunityStatus.EVALUATED, OpportunityStatus.ARCHIVED],
      [OpportunityStatus.ENRICHING]: [OpportunityStatus.ENRICHED, OpportunityStatus.DISCOVERED, OpportunityStatus.ARCHIVED],
      [OpportunityStatus.ENRICHED]: [OpportunityStatus.EVALUATED, OpportunityStatus.ENRICHING, OpportunityStatus.ARCHIVED],
      [OpportunityStatus.EVALUATED]: [OpportunityStatus.UNDER_REVIEW, OpportunityStatus.APPROVED, OpportunityStatus.REJECTED, OpportunityStatus.ENRICHED, OpportunityStatus.LAUNCH_PROPOSED, OpportunityStatus.ARCHIVED],
      [OpportunityStatus.UNDER_REVIEW]: [OpportunityStatus.APPROVED, OpportunityStatus.REJECTED, OpportunityStatus.ENRICHED, OpportunityStatus.EVALUATED],
      [OpportunityStatus.APPROVED]: [OpportunityStatus.LAUNCH_PROPOSED, OpportunityStatus.PLANNED, OpportunityStatus.ARCHIVED],
      [OpportunityStatus.REJECTED]: [OpportunityStatus.ENRICHED, OpportunityStatus.ARCHIVED],
      [OpportunityStatus.LAUNCH_PROPOSED]: [OpportunityStatus.PLANNED, OpportunityStatus.LAUNCHED, OpportunityStatus.APPROVED, OpportunityStatus.ARCHIVED],
      [OpportunityStatus.PLANNED]: [OpportunityStatus.LAUNCHED, OpportunityStatus.ARCHIVED],
      [OpportunityStatus.LAUNCHED]: [OpportunityStatus.MONITORING, OpportunityStatus.ARCHIVED],
      [OpportunityStatus.DEPLOYED]: [OpportunityStatus.MONITORING, OpportunityStatus.ARCHIVED],
      [OpportunityStatus.MONITORING]: [OpportunityStatus.ARCHIVED],
      [OpportunityStatus.MONITORED]: [OpportunityStatus.ARCHIVED],
      [OpportunityStatus.ARCHIVED]: [OpportunityStatus.DISCOVERED],
    };
    const ok = (allowed[from] ?? []).includes(to);
    if (!ok && from !== to) throw new BadRequestException(`Invalid opportunity transition: ${from} -> ${to}`);
  }

  async transition(workspaceId: string, opportunityId: string, status: OpportunityStatus, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const opp = await this.requireOpportunity(m, workspaceId, opportunityId);
      this.assertTransition(opp.status, status);
      await m.getRepository(Opportunity).update({ id: opportunityId, workspaceId }, { status, approvedBy: status === OpportunityStatus.APPROVED ? (actorId ?? opp.approvedBy ?? null) : opp.approvedBy, approvedAt: status === OpportunityStatus.APPROVED ? new Date() : opp.approvedAt });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'opportunity.status_changed', resourceType: 'opportunity', resourceId: opportunityId, metadata: { from: opp.status, to: status } as any });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType:'opportunity.status_changed', aggregateType:'opportunity', aggregateId: opportunityId, payload:{ opportunityId, from: opp.status, to: status } });
      return { ...opp, status };
    });
  }
  async createLaunchProposal(workspaceId: string, opportunityId: string, dto: CreateLaunchProposalDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const opp = await this.requireOpportunity(m, workspaceId, opportunityId);
      const allowed: OpportunityStatus[] = [OpportunityStatus.EVALUATED, OpportunityStatus.UNDER_REVIEW, OpportunityStatus.APPROVED, OpportunityStatus.LAUNCH_PROPOSED];
      if (!allowed.includes(opp.status)) throw new BadRequestException(`Opportunity cannot be proposed from status '${opp.status}'`);
      const proposal = await m.getRepository(LaunchProposal).save({ workspaceId, opportunityId, portfolioId: dto.portfolioId, proposedBy: actorId ?? null, name: dto.name, slug: dto.slug, status: 'proposed', plan: dto.plan ?? {} });
      await m.getRepository(Opportunity).update({ id: opportunityId, workspaceId }, { status: OpportunityStatus.LAUNCH_PROPOSED });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'opportunity.launch_proposed', resourceType: 'opportunity', resourceId: opportunityId, metadata: { launchProposalId: proposal.id, portfolioId: dto.portfolioId } as any });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType:'opportunity.launch_proposed', aggregateType:'launch_proposal', aggregateId: proposal.id, payload:{ opportunityId, launchProposalId: proposal.id, portfolioId: dto.portfolioId, name: dto.name, slug: dto.slug } });
      return { opportunityId, status: OpportunityStatus.LAUNCH_PROPOSED, proposal };
    });
  }

  async listLaunchProposals(workspaceId: string, opportunityId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => { await this.requireOpportunity(m, workspaceId, opportunityId); return m.getRepository(LaunchProposal).find({ where: { opportunityId, workspaceId }, order: { createdAt: 'DESC' } }); });
  }
  private async requireOpportunity(manager: any, workspaceId: string, opportunityId: string) {
    const opp = await manager.getRepository(Opportunity).findOne({ where: { id: opportunityId, workspaceId } });
    if (!opp) throw new NotFoundException('Opportunity not found');
    return opp as Opportunity;
  }

  async create(workspaceId: string, dto: CreateOpportunityDto) {
    if (!workspaceId) throw new BadRequestException('x-workspace-id is required');
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      const repo = manager.getRepository(Opportunity);
      const opp = await repo.save(repo.create({
        workspaceId,
        title: dto.title,
        slug: dto.slug,
        proposition: dto.proposition ?? dto.summary ?? null,
        summary: dto.summary ?? null,
        market: dto.market ?? null,
        language: dto.language ?? 'en',
        intent: dto.intent ?? null,
        recommendedAssetType: dto.recommendedAssetType ?? null,
        currencyCode: dto.currencyCode ?? null,
      }));
      await manager.getRepository(OutboxEvent).insert({
        workspaceId,
        eventType: 'opportunity.discovered',
        aggregateType: 'opportunity',
        aggregateId: opp.id,
        payload: { opportunityId: opp.id, title: opp.title },
      });
      return opp;
    });
  }

  async score(workspaceId: string, opportunityId: string, dto: ScoreOpportunityDto) {
    if (!workspaceId) throw new BadRequestException('x-workspace-id is required');
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      const oppRepo = manager.getRepository(Opportunity);
      const opp = await oppRepo.findOne({ where: { id: opportunityId, workspaceId } });
      if (!opp) throw new NotFoundException('Opportunity not found');
      if ([OpportunityStatus.ARCHIVED, OpportunityStatus.REJECTED].includes(opp.status)) {
        throw new BadRequestException(`Opportunity cannot be scored from status '${opp.status}'`);
      }

      const total = (
        0.20 * dto.demandScore +
        0.20 * dto.monetizationScore +
        0.15 * dto.competitionScore +
        0.15 * dto.intentScore +
        0.15 * dto.executionScore +
        0.15 * dto.fitScore
      );

      const [ev, comp, est] = await Promise.all([
        manager.query(`SELECT count(*)::int as n, count(*) FILTER (WHERE verification_status in ('verified','provider'))::int as verified, max(observed_at) as "latestObserved" FROM opportunity_evidence WHERE workspace_id=$1 AND opportunity_id=$2 AND (expires_at IS NULL OR expires_at > now()) AND observed_at <= now()`, [workspaceId, opportunityId]).then((r: Array<{ n: number; verified: number; latestObserved: string | Date | null }>) => r[0] ?? { n: 0, verified: 0, latestObserved: null }),
        manager.query(`SELECT count(*)::int as n FROM competitor_observations WHERE workspace_id=$1 AND opportunity_id=$2`, [workspaceId, opportunityId]).then((r: Array<{ n: number }>) => r[0] ?? { n: 0 }),
        manager.query(`SELECT count(*)::int as n FROM market_estimates WHERE workspace_id=$1 AND opportunity_id=$2`, [workspaceId, opportunityId]).then((r: Array<{ n: number }>) => r[0] ?? { n: 0 }),
      ]);
      const evidenceCount = Number(ev.n ?? 0); const verifiedCount = Number(ev.verified ?? 0);
      const compCount = Number(comp.n ?? 0); const estCount = Number(est.n ?? 0);
      const quality = computeEvidenceConfidence({ evidenceCount, verifiedCount, estimateCount: estCount, latestObservedAt: ev.latestObserved ?? null });
      const computedConfidence = quality.confidence;
      const confidence = dto.confidenceScore == null ? computedConfidence : dto.confidenceScore;

      const scoreRepo = manager.getRepository(OpportunityScore);
      const score = await scoreRepo.save(scoreRepo.create({
        workspaceId,
        opportunityId,
        modelVersion: dto.modelVersion ?? 'v1-weighted',
        scoringVersion: dto.modelVersion ?? '1.0.0',
        totalScore: n(total),
        demandScore: n(dto.demandScore),
        monetizationScore: n(dto.monetizationScore),
        competitionScore: n(dto.competitionScore),
        intentScore: n(dto.intentScore),
        executionScore: n(dto.executionScore),
        fitScore: n(dto.fitScore),
        confidenceScore: n(confidence),
        riskLevel: total >= 70 ? 'low' : total >= 50 ? 'medium' : 'high',
        factors: { weights: { demand: 0.2, monetization: 0.2, competition: 0.15, intent: 0.15, execution: 0.15, fit: 0.15 }, evidenceCount, verifiedEvidenceCount: verifiedCount, competitorCount: compCount, estimateCount: estCount, stale: quality.stale, stalePenalty: quality.stalePenalty, expiredEvidenceExcluded: true, confidenceSource: dto.confidenceScore == null ? 'computed' : 'manual' },
        explanations: { formula: '0.20D+0.20M+0.15C+0.15I+0.15E+0.15F', confidence: '30 + 8*activeEvidence + 6*verifiedActiveEvidence + 5*estimates - stalePenalty (clamped)', stale: quality.stale, evidenceAgeDays: quality.ageDays },
        inputs: dto as unknown as Record<string, unknown>,
      }));

      await oppRepo.update({ id: opportunityId, workspaceId }, {
        currentScore: n(total),
        confidenceScore: n(confidence),
        status: OpportunityStatus.EVALUATED,
      });
      await manager.getRepository(AuditLog).insert({ workspaceId, actorId: null, action: 'opportunity.scored', resourceType: 'opportunity', resourceId: opportunityId, metadata: { scoreId: score.id, totalScore: n(total), confidenceScore: n(confidence), modelVersion: dto.modelVersion ?? 'v1-weighted' } as any });

      await manager.getRepository(OutboxEvent).insert({
        workspaceId,
        eventType: 'opportunity.scored',
        aggregateType: 'opportunity',
        aggregateId: opportunityId,
        payload: { opportunityId, totalScore: n(total), confidenceScore: n(confidence), scoreId: score.id, stale: quality.stale },
      });

      return score;
    });
  }

  async launch(workspaceId: string, opportunityId: string, dto: LaunchOpportunityDto, actorId?: string) {
    if (!workspaceId) throw new BadRequestException('x-workspace-id is required');
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (manager) => {
      const oppRepo = manager.getRepository(Opportunity);
      const opp = await oppRepo.findOne({ where: { id: opportunityId, workspaceId } });
      if (!opp) throw new NotFoundException('Opportunity not found');

      const allowed: OpportunityStatus[] = [OpportunityStatus.EVALUATED, OpportunityStatus.APPROVED, OpportunityStatus.LAUNCH_PROPOSED, OpportunityStatus.PLANNED, OpportunityStatus.LAUNCHED];
      if (!allowed.includes(opp.status)) {
        throw new BadRequestException(`Opportunity cannot be launched from status '${opp.status}'`);
      }

      const type = (opp.recommendedAssetType as AssetType) ?? AssetType.BLOG;
      const validType = Object.values(AssetType).includes(type) ? type : AssetType.BLOG;

      const asset = await manager.getRepository(Asset).save({
        workspaceId,
        portfolioId: dto.portfolioId,
        name: dto.name,
        slug: dto.slug,
        type: validType,
        primaryLocale: dto.primaryLocale ?? opp.language ?? 'en',
        targetMarkets: opp.market ? [opp.market] : [],
      });

      await oppRepo.update({ id: opportunityId, workspaceId }, {
        status: OpportunityStatus.LAUNCHED,
        approvedAt: opp.approvedAt ?? new Date(),
      } as Partial<Opportunity>);
      await manager.getRepository(LaunchProposal).update({ workspaceId, opportunityId, status: 'proposed' }, { status: 'launched' });
      await manager.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'opportunity.launched', resourceType: 'opportunity', resourceId: opportunityId, metadata: { assetId: asset.id, portfolioId: dto.portfolioId } as any });

      await manager.getRepository(OutboxEvent).insert({
        workspaceId,
        eventType: 'opportunity.launched',
        aggregateType: 'opportunity',
        aggregateId: opportunityId,
        payload: { opportunityId, assetId: asset.id, portfolioId: dto.portfolioId },
      });
      await manager.getRepository(OutboxEvent).insert({
        workspaceId,
        eventType: 'asset.created',
        aggregateType: 'asset',
        aggregateId: asset.id,
        payload: { assetId: asset.id, portfolioId: dto.portfolioId, source: 'opportunity', opportunityId },
      });

      return { opportunityId, asset };
    });
  }
}
