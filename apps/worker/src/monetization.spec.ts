import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AppDataSource, MonetizationEvent, MonetizationEventStatus, withWorkspaceContext } from '@adverse/database';
import { handleMonetizationEventIngested } from './monetization';

async function insertWorkspace(slug: string): Promise<string> {
  const workspaceId = randomUUID();
  await AppDataSource.query(`INSERT INTO workspaces (id,name,slug,type,status,settings) VALUES ($1,$2,$3,'internal','active','{}'::jsonb)`, [workspaceId, `Mon ${slug}`, slug]);
  return workspaceId;
}

async function main() {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  const workspaceId = await insertWorkspace(`mon-${randomUUID().slice(0, 8)}`);
  try {
    const eventId = randomUUID();
    await withWorkspaceContext(AppDataSource, { workspaceId }, async (m) => {
      await m.getRepository(MonetizationEvent).insert({
        id: eventId,
        workspaceId,
        providerKey: 'adsense',
        providerAccountId: null,
        providerEventId: `evt-${eventId.slice(0, 8)}`,
        eventType: 'payout.reported',
        status: MonetizationEventStatus.NORMALIZED,
        signatureValid: null,
        rawPayload: { amount: '1.00' },
        normalizedPayload: { amount: '1.00', currency: 'USD' },
        errorMessage: null,
        receivedAt: new Date(),
        processedAt: null,
      } as any);
    });

    const first = await handleMonetizationEventIngested({ workspaceId, eventId });
    assert.equal(first.ok, true);
    assert.equal(first.alreadyProcessed, false);
    const second = await handleMonetizationEventIngested({ workspaceId, eventId });
    assert.equal(second.alreadyProcessed, true);

    const row = (await AppDataSource.query(`SELECT status, processed_at FROM monetization_events WHERE id=$1`, [eventId]))[0] as { status: string; processed_at: Date | null };
    assert.equal(row.status, 'normalized');
    assert.ok(row.processed_at);
    console.log('monetization worker spec: OK');
  } finally {
    await AppDataSource.query('DELETE FROM workspaces WHERE id=$1', [workspaceId]);
    await AppDataSource.destroy();
  }
}

void main().catch((err) => { console.error(err); process.exit(1); });
