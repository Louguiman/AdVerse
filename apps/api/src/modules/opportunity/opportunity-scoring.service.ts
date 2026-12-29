import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuditLog, DEFAULT_SCORING_CONFIG, DEFAULT_SCORING_CONFIG_KEY, OpportunityScoringConfig, canonicalScoringConfigHash, validateScoringConfigShape, withWorkspaceContext } from '@adverse/database';
import type { OpportunityScoringConfigShape } from '@adverse/database';
import { CreateScoringConfigDto } from './dto/create-scoring-config.dto';

function mapConfigRow(row: OpportunityScoringConfig): OpportunityScoringConfigShape {
  return validateScoringConfigShape({
    key: row.key,
    version: row.version,
    weights: row.weights,
    staleTotalPenaltyPoints: Number(row.staleTotalPenaltyPoints),
    staleAfterDays: Number(row.staleAfterDays),
    riskThresholds: { low: Number(row.riskLowThreshold), medium: Number(row.riskMediumThreshold) },
  });
}

function defaultShape(key = DEFAULT_SCORING_CONFIG_KEY): OpportunityScoringConfigShape {
  return {
    key,
    version: DEFAULT_SCORING_CONFIG.version,
    weights: { ...DEFAULT_SCORING_CONFIG.weights },
    staleTotalPenaltyPoints: DEFAULT_SCORING_CONFIG.staleTotalPenaltyPoints,
    staleAfterDays: DEFAULT_SCORING_CONFIG.staleAfterDays,
    riskThresholds: { ...DEFAULT_SCORING_CONFIG.riskThresholds },
  };
}

export async function loadOpportunityScoringConfig(
  manager: EntityManager,
  workspaceId: string,
  version?: string,
  key = DEFAULT_SCORING_CONFIG_KEY,
): Promise<OpportunityScoringConfigShape> {
  const repo = manager.getRepository(OpportunityScoringConfig);
  if (version) {
    const rows = await repo.find({ where: { workspaceId, version } });
    const pinned = rows.find((r) => r.key === DEFAULT_SCORING_CONFIG_KEY) ?? rows[0];
    if (!pinned) throw new BadRequestException(`Scoring config version not found: ${version}`);
    return mapConfigRow(pinned);
  }
  const active = await repo.findOne({ where: { workspaceId, key, isActive: true } });
  return active ? mapConfigRow(active) : defaultShape(key);
}

@Injectable()
export class OpportunityScoringService {
  constructor(private readonly dataSource: DataSource) {}

  async list(workspaceId: string, key?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      return manager.getRepository(OpportunityScoringConfig).find({
        where: key ? { workspaceId, key } : { workspaceId },
        order: { createdAt: 'DESC' },
      });
    });
  }

  async create(workspaceId: string, dto: CreateScoringConfigDto, actorId: string) {
    const key = dto.key ?? DEFAULT_SCORING_CONFIG_KEY;
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`scoring-config:${workspaceId}:${key}`]);
      const base = await loadOpportunityScoringConfig(manager, workspaceId, undefined, key);
      const mergedWeights = {
        ...base.weights,
        demand: dto.weights?.demand ?? base.weights.demand,
        monetization: dto.weights?.monetization ?? base.weights.monetization,
        competition: dto.weights?.competition ?? base.weights.competition,
        intent: dto.weights?.intent ?? base.weights.intent,
        execution: dto.weights?.execution ?? base.weights.execution,
        fit: dto.weights?.fit ?? base.weights.fit,
      };

      let candidate: OpportunityScoringConfigShape;
      try {
        candidate = validateScoringConfigShape({
          key,
          version: dto.version,
          weights: mergedWeights,
          staleTotalPenaltyPoints: dto.staleTotalPenaltyPoints ?? base.staleTotalPenaltyPoints,
          staleAfterDays: dto.staleAfterDays ?? base.staleAfterDays,
          riskThresholds: {
            low: dto.riskLowThreshold ?? base.riskThresholds.low,
            medium: dto.riskMediumThreshold ?? base.riskThresholds.medium,
          },
        });
      } catch (err) {
        throw new BadRequestException(err instanceof Error ? err.message : 'Invalid scoring config');
      }

      const repo = manager.getRepository(OpportunityScoringConfig);
      const existing = await repo.findOne({ where: { workspaceId, key: candidate.key, version: candidate.version } });
      if (existing) {
        throw new ConflictException(`Scoring config version '${candidate.version}' already exists and is immutable`);
      }

      const isActive = dto.isActive ?? true;
      if (isActive) {
        await repo.update({ workspaceId, key: candidate.key, isActive: true }, { isActive: false });
      }

      const row = await repo.save(repo.create({
        workspaceId,
        key: candidate.key,
        version: candidate.version,
        weights: candidate.weights,
        staleTotalPenaltyPoints: candidate.staleTotalPenaltyPoints.toFixed(2),
        staleAfterDays: candidate.staleAfterDays,
        riskLowThreshold: candidate.riskThresholds.low.toFixed(2),
        riskMediumThreshold: candidate.riskThresholds.medium.toFixed(2),
        isActive,
        createdBy: actorId,
      }));

      const configHash = canonicalScoringConfigHash(candidate);
      await manager.getRepository(AuditLog).insert({
        workspaceId,
        actorId,
        action: 'opportunity.scoring_config_created',
        resourceType: 'opportunity_scoring_config',
        resourceId: row.id,
        metadata: {
          key: row.key,
          version: row.version,
          isActive: row.isActive,
          configHash,
          weights: row.weights as unknown as Record<string, unknown>,
          staleTotalPenaltyPoints: row.staleTotalPenaltyPoints,
          staleAfterDays: row.staleAfterDays,
          riskThresholds: candidate.riskThresholds,
        } as any,
      });

      return row;
    });
  }

  async activate(workspaceId: string, id: string, actorId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (manager) => {
      const repo = manager.getRepository(OpportunityScoringConfig);
      const found = await repo.findOne({ where: { id, workspaceId } });
      if (!found) throw new NotFoundException('Scoring config not found');

      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`scoring-config:${workspaceId}:${found.key}`]);
      const row = await repo.findOne({ where: { id, workspaceId } });
      if (!row) throw new NotFoundException('Scoring config not found');

      if (!row.isActive) {
        await repo.update({ workspaceId, key: row.key, isActive: true }, { isActive: false });
        await repo.update({ id: row.id, workspaceId }, { isActive: true });
      }

      const shape = mapConfigRow({ ...row, isActive: true });
      await manager.getRepository(AuditLog).insert({
        workspaceId,
        actorId,
        action: 'opportunity.scoring_config_activated',
        resourceType: 'opportunity_scoring_config',
        resourceId: row.id,
        metadata: { key: row.key, version: row.version, configHash: canonicalScoringConfigHash(shape) } as any,
      });

      return { ...row, isActive: true };
    });
  }
}
