import type { EntityManager } from 'typeorm';
import { BusinessIdempotencyKey } from '../entities/idempotency/business-idempotency-key.entity';

export async function claimBusinessIdempotencyKey(
  manager: EntityManager,
  workspaceId: string,
  key: string,
): Promise<boolean> {
  await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`business-idempotency:${key}`]);
  const repo = manager.getRepository(BusinessIdempotencyKey);
  const existing = await repo.findOne({ where: { workspaceId, key } });
  if (existing) return false;
  await repo.insert({ workspaceId, key });
  return true;
}
