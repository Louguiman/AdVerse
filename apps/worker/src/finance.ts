import { EntityManager } from 'typeorm';
import {
  AuditLog,
  FinanceAccount,
  FinanceAccountType,
  FinanceEntry,
  FinanceEntrySide,
  FinanceRecognitionStatus,
  FinanceTransaction,
  FinanceTransactionStatus,
  MonetizationAttribution,
  OutboxEvent,
  withWorkspaceContext,
  AppDataSource,
} from '@adverse/database';

type FinancePostingInput = {
  workspaceId: string;
  attributionId: string;
};

async function ensureAccount(manager: EntityManager, workspaceId: string, code: string, name: string, type: FinanceAccountType, currency: string) {
  const repo = manager.getRepository(FinanceAccount);
  const existing = await repo.findOne({ where: { workspaceId, code } as any });
  if (existing) return existing;
  return repo.save({ workspaceId, code, name, type, currency, externalRef: null, metadata: { system: true }, createdBy: null, deletedAt: null });
}

export async function handleFinancePostingCompleted(input: FinancePostingInput): Promise<{ ok: true; attributionId: string; transactionId: string; status: string; alreadyProcessed: boolean }> {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (m) => {
    const attribution = await m.getRepository(MonetizationAttribution).findOne({ where: { id: input.attributionId, workspaceId: input.workspaceId } as any });
    if (!attribution) throw new Error(`Monetization attribution not found: ${input.attributionId}`);
    const transactionRepo = m.getRepository(FinanceTransaction);
    const existing = await transactionRepo.findOne({ where: { workspaceId: input.workspaceId, sourceType: 'monetization_attribution', sourceId: attribution.id } as any });
    if (existing) return { ok: true as const, attributionId: attribution.id, transactionId: existing.id, status: existing.status, alreadyProcessed: true };
    const currency = attribution.currency || 'XXX';
    const receivable = await ensureAccount(m, input.workspaceId, 'monetization-ar', 'Monetization Receivable', FinanceAccountType.ASSET, currency);
    const revenue = await ensureAccount(m, input.workspaceId, 'monetization-revenue', 'Monetization Revenue', FinanceAccountType.REVENUE, currency);
    const transaction = await transactionRepo.save({
      workspaceId: input.workspaceId,
      transactionKey: `monetization-attribution-${attribution.id}`,
      sourceType: 'monetization_attribution',
      sourceId: attribution.id,
      description: `Monetization attribution ${attribution.attributionKey}`,
      currency,
      status: FinanceTransactionStatus.POSTED,
      occurredAt: attribution.postedAt ?? new Date(),
      postedAt: attribution.postedAt ?? new Date(),
      metadata: { attributionId: attribution.id, eventId: attribution.eventId },
      createdBy: null,
    });
    await m.getRepository(FinanceEntry).save([
      {
        workspaceId: input.workspaceId, transactionId: transaction.id, accountId: receivable.id,
        side: FinanceEntrySide.DEBIT, amount: attribution.amount, currency,
        recognitionStatus: FinanceRecognitionStatus.CONFIRMED, assetId: attribution.assetId,
        attributionId: attribution.id, sourceType: 'monetization_attribution', sourceId: attribution.id,
        metadata: { eventId: attribution.eventId },
      },
      {
        workspaceId: input.workspaceId, transactionId: transaction.id, accountId: revenue.id,
        side: FinanceEntrySide.CREDIT, amount: attribution.amount, currency,
        recognitionStatus: FinanceRecognitionStatus.CONFIRMED, assetId: attribution.assetId,
        attributionId: attribution.id, sourceType: 'monetization_attribution', sourceId: attribution.id,
        metadata: { eventId: attribution.eventId },
      },
    ]);
    await m.getRepository(AuditLog).insert({
      workspaceId: input.workspaceId, actorId: null, action: 'finance.monetization_attribution_posted',
      resourceType: 'finance_transaction', resourceId: transaction.id,
      metadata: { attributionId: attribution.id, amount: attribution.amount, currency } as any,
    } as any);
    await m.getRepository(OutboxEvent).insert({
      workspaceId: input.workspaceId, eventType: 'finance.transaction_posted', aggregateType: 'finance_transaction',
      aggregateId: transaction.id,
      payload: { workspaceId: input.workspaceId, transactionId: transaction.id, attributionId: attribution.id, debit: attribution.amount, credit: attribution.amount },
    } as any);
    return { ok: true as const, attributionId: attribution.id, transactionId: transaction.id, status: transaction.status, alreadyProcessed: false };
  });
}
