import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, In, IsNull } from 'typeorm';
import {
  Asset,
  AuditLog,
  FinanceAccount,
  FinanceAccountType,
  FinanceCostAllocation,
  FinanceCostAllocationStatus,
  FinanceEntry,
  FinanceEntrySide,
  FinanceRecognitionEvent,
  FinanceRecognitionStatus,
  FinanceTransaction,
  FinanceTransactionStatus,
  MonetizationAttribution,
  OutboxEvent,
  withWorkspaceContext,
} from '@adverse/database';
import { CreateFinanceAccountDto } from './dto/create-finance-account.dto';
import { CreateFinanceCostAllocationDto } from './dto/create-finance-cost-allocation.dto';
import { CreateFinanceTransactionDto } from './dto/create-finance-transaction.dto';
import { FinanceWindowDto } from './dto/finance-window.dto';
import { RecordFinanceRecognitionDto } from './dto/record-finance-recognition.dto';

@Injectable()
export class FinanceService {
  constructor(private readonly dataSource: DataSource) {}

  private async requireAsset(manager: EntityManager, workspaceId: string, assetId?: string) {
    if (!assetId) return null;
    const asset = await manager.getRepository(Asset).findOne({ where: { id: assetId, workspaceId } as any });
    if (!asset) throw new NotFoundException('Asset not found');
    return asset;
  }

  private async audit(manager: EntityManager, workspaceId: string, actorId: string | undefined, action: string, resourceType: string, resourceId: string, metadata: Record<string, unknown>) {
    await manager.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action, resourceType, resourceId, metadata: metadata as any } as any);
  }

  private async emit(manager: EntityManager, workspaceId: string, eventType: string, aggregateType: string, aggregateId: string, payload: Record<string, unknown>) {
    await manager.getRepository(OutboxEvent).insert({ workspaceId, eventType, aggregateType, aggregateId, payload: payload as any } as any);
  }

  private recognitionOrder(status: FinanceRecognitionStatus): number {
    return [
      FinanceRecognitionStatus.ESTIMATED,
      FinanceRecognitionStatus.CONFIRMED,
      FinanceRecognitionStatus.APPROVED,
      FinanceRecognitionStatus.PAYABLE,
      FinanceRecognitionStatus.PAID,
      FinanceRecognitionStatus.CASH_RECEIVED,
    ].indexOf(status);
  }

  listAccounts(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(FinanceAccount).find({ where: { workspaceId, deletedAt: IsNull() } as any, order: { createdAt: 'DESC' } }),
    );
  }

  createAccount(workspaceId: string, dto: CreateFinanceAccountDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const row = await m.getRepository(FinanceAccount).save({
        workspaceId, code: dto.code, name: dto.name, type: dto.type,
        currency: dto.currency ?? 'XXX', externalRef: dto.externalRef ?? null,
        metadata: dto.metadata ?? {}, createdBy: actorId ?? null,
      });
      await this.audit(m, workspaceId, actorId, 'finance.account_created', 'finance_account', row.id, { code: row.code, type: row.type });
      await this.emit(m, workspaceId, 'finance.account_created', 'finance_account', row.id, { workspaceId, accountId: row.id, code: row.code, type: row.type });
      return row;
    });
  }

  listTransactions(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(FinanceTransaction).find({ where: { workspaceId } as any, order: { createdAt: 'DESC' } }),
    );
  }

  listEntries(workspaceId: string, transactionId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(FinanceEntry).find({ where: { workspaceId, ...(transactionId ? { transactionId } : {}) } as any, order: { createdAt: 'ASC' } }),
    );
  }

  createTransaction(workspaceId: string, dto: CreateFinanceTransactionDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      if (dto.entries.length < 2) throw new BadRequestException('A finance transaction requires at least two entries');
      const accountIds = [...new Set(dto.entries.map((entry) => entry.accountId))];
      const accounts = await m.getRepository(FinanceAccount).find({ where: { id: In(accountIds), workspaceId, deletedAt: IsNull() } as any });
      if (accounts.length !== accountIds.length) throw new NotFoundException('Finance account not found');
      const attributionIds = [...new Set(dto.entries.map((entry) => entry.attributionId).filter((id): id is string => Boolean(id)))];
      if (attributionIds.length > 0) {
        const attributions = await m.getRepository(MonetizationAttribution).find({ where: { id: In(attributionIds), workspaceId } as any });
        if (attributions.length !== attributionIds.length) throw new NotFoundException('Monetization attribution not found');
      }
      for (const entry of dto.entries) {
        await this.requireAsset(m, workspaceId, entry.assetId);
      }
      const transaction = await m.getRepository(FinanceTransaction).save({
        workspaceId, transactionKey: dto.transactionKey, sourceType: dto.sourceType ?? null,
        sourceId: dto.sourceId ?? null, description: dto.description, currency: dto.currency ?? 'XXX',
        status: FinanceTransactionStatus.DRAFT, occurredAt: dto.occurredAt ? new Date(dto.occurredAt) : new Date(),
        metadata: dto.metadata ?? {}, createdBy: actorId ?? null,
      });
      const entries = await m.getRepository(FinanceEntry).save(dto.entries.map((entry) => ({
        workspaceId, transactionId: transaction.id, accountId: entry.accountId, side: entry.side,
        amount: entry.amount, currency: entry.currency ?? transaction.currency,
        recognitionStatus: entry.recognitionStatus ?? FinanceRecognitionStatus.ESTIMATED,
        assetId: entry.assetId ?? null, attributionId: entry.attributionId ?? null,
        sourceType: entry.sourceType ?? null, sourceId: entry.sourceId ?? null, metadata: entry.metadata ?? {},
      })));
      await this.audit(m, workspaceId, actorId, 'finance.transaction_created', 'finance_transaction', transaction.id, { transactionKey: transaction.transactionKey, entryCount: entries.length });
      await this.emit(m, workspaceId, 'finance.transaction_created', 'finance_transaction', transaction.id, { workspaceId, transactionId: transaction.id, entryCount: entries.length });
      return { ...transaction, entries };
    });
  }

  postTransaction(workspaceId: string, transactionId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(FinanceTransaction);
      const transaction = await repo.findOne({ where: { id: transactionId, workspaceId } as any });
      if (!transaction) throw new NotFoundException('Finance transaction not found');
      if (transaction.status === FinanceTransactionStatus.POSTED) {
        const entries = await m.getRepository(FinanceEntry).find({ where: { workspaceId, transactionId } as any });
        return { ...transaction, entries, debit: null, credit: null, idempotent: true };
      }
      const [totals] = await m.query(
        `SELECT COALESCE(SUM(CASE WHEN side = 'debit' THEN amount ELSE 0 END), 0)::text AS debit, COALESCE(SUM(CASE WHEN side = 'credit' THEN amount ELSE 0 END), 0)::text AS credit FROM finance_entries WHERE workspace_id = $1 AND transaction_id = $2`,
        [workspaceId, transactionId],
      );
      if (totals.debit !== totals.credit) throw new BadRequestException('Finance transaction must have balanced debit and credit entries');
      transaction.status = FinanceTransactionStatus.POSTED;
      transaction.postedAt = new Date();
      const saved = await repo.save(transaction);
      const entries = await m.getRepository(FinanceEntry).find({ where: { workspaceId, transactionId } as any });
      await this.audit(m, workspaceId, actorId, 'finance.transaction_posted', 'finance_transaction', transaction.id, { debit: totals.debit, credit: totals.credit });
      await this.emit(m, workspaceId, 'finance.transaction_posted', 'finance_transaction', transaction.id, { workspaceId, transactionId: transaction.id, debit: totals.debit, credit: totals.credit });
      return { ...saved, entries, debit: totals.debit, credit: totals.credit, idempotent: false };
    });
  }

  recordRecognition(workspaceId: string, entryId: string, dto: RecordFinanceRecognitionDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const entry = await m.getRepository(FinanceEntry).findOne({ where: { id: entryId, workspaceId } as any });
      if (!entry) throw new NotFoundException('Finance entry not found');
      const repo = m.getRepository(FinanceRecognitionEvent);
      const history = await repo.find({ where: { workspaceId, entryId } as any, order: { occurredAt: 'DESC', createdAt: 'DESC' } });
      const latest = history[0];
      const currentStatus = latest?.toStatus ?? entry.recognitionStatus;
      if (currentStatus === dto.toStatus) {
        return latest ?? { id: null, entryId, fromStatus: currentStatus, toStatus: currentStatus, occurredAt: entry.createdAt, metadata: {}, idempotent: true };
      }
      if (this.recognitionOrder(currentStatus) < 0 || this.recognitionOrder(dto.toStatus) < 0) throw new BadRequestException('Unsupported recognition status');
      if (this.recognitionOrder(dto.toStatus) <= this.recognitionOrder(currentStatus)) throw new BadRequestException('Recognition status cannot move backwards');
      const eventKey = dto.eventKey ?? `${workspaceId}:${entryId}:${dto.toStatus}`;
      const existing = await repo.findOne({ where: { workspaceId, eventKey } as any });
      if (existing) return existing;
      const event = await repo.save({
        workspaceId, entryId, eventKey, fromStatus: currentStatus, toStatus: dto.toStatus,
        occurredAt: dto.occurredAt ? new Date(dto.occurredAt) : new Date(), metadata: dto.metadata ?? {}, createdBy: actorId ?? null,
      });
      await this.audit(m, workspaceId, actorId, 'finance.recognition_status_changed', 'finance_entry', entryId, { from: currentStatus, to: dto.toStatus });
      await this.emit(m, workspaceId, 'finance.recognition_status_changed', 'finance_entry', entryId, { workspaceId, entryId, from: currentStatus, to: dto.toStatus });
      return event;
    });
  }

  listCostAllocations(workspaceId: string, key?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(FinanceCostAllocation).find({ where: { workspaceId, ...(key ? { key } : {}) } as any, order: { key: 'ASC', version: 'DESC' } }),
    );
  }

  createCostAllocation(workspaceId: string, dto: CreateFinanceCostAllocationDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      await this.requireAsset(m, workspaceId, dto.assetId);
      if (new Date(dto.periodStart) > new Date(dto.periodEnd)) throw new BadRequestException('periodStart must be before periodEnd');
      const [next] = await m.query(`SELECT COALESCE(MAX(version), 0) + 1 AS version FROM finance_cost_allocations WHERE workspace_id = $1 AND key = $2`, [workspaceId, dto.key]);
      const row = await m.getRepository(FinanceCostAllocation).save({
        workspaceId, key: dto.key, version: dto.version ?? Number(next.version), periodStart: new Date(dto.periodStart),
        periodEnd: new Date(dto.periodEnd), amount: dto.amount, currency: dto.currency ?? 'XXX',
        allocationBasis: dto.allocationBasis ?? 'even', assetId: dto.assetId ?? null,
        status: FinanceCostAllocationStatus.DRAFT, metadata: dto.metadata ?? {}, createdBy: actorId ?? null,
      });
      await this.audit(m, workspaceId, actorId, 'finance.cost_allocation_created', 'finance_cost_allocation', row.id, { key: row.key, version: row.version });
      await this.emit(m, workspaceId, 'finance.cost_allocation_created', 'finance_cost_allocation', row.id, { workspaceId, costAllocationId: row.id, version: row.version });
      return row;
    });
  }

  approveCostAllocation(workspaceId: string, costAllocationId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(FinanceCostAllocation);
      const row = await repo.findOne({ where: { id: costAllocationId, workspaceId } as any });
      if (!row) throw new NotFoundException('Finance cost allocation not found');
      if (row.status === FinanceCostAllocationStatus.APPROVED) return row;
      row.status = FinanceCostAllocationStatus.APPROVED;
      row.approvedAt = new Date();
      const saved = await repo.save(row);
      await this.audit(m, workspaceId, actorId, 'finance.cost_allocation_approved', 'finance_cost_allocation', row.id, { key: row.key, version: row.version });
      await this.emit(m, workspaceId, 'finance.cost_allocation_approved', 'finance_cost_allocation', row.id, { workspaceId, costAllocationId: row.id, key: row.key, version: row.version });
      return saved;
    });
  }

  profitability(workspaceId: string, query: FinanceWindowDto) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      await this.requireAsset(m, workspaceId, query.assetId);
      const windowStart = query.windowStart ? new Date(query.windowStart) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const windowEnd = query.windowEnd ? new Date(query.windowEnd) : new Date();
      if (windowStart > windowEnd) throw new BadRequestException('windowStart must be before windowEnd');
      const [result] = await m.query(
        `
        WITH entry_status AS (
          SELECT fe.*, COALESCE(re.to_status, fe.recognition_status) AS effective_status
          FROM finance_entries fe
          LEFT JOIN LATERAL (
            SELECT fre.to_status FROM finance_recognition_events fre
            WHERE fre.workspace_id = fe.workspace_id AND fre.entry_id = fe.id
            ORDER BY fre.occurred_at DESC, fre.created_at DESC
            LIMIT 1
          ) re ON true
          WHERE fe.workspace_id = $1
            AND fe.created_at >= $2 AND fe.created_at < $3
            AND ($4::uuid IS NULL OR fe.asset_id = $4::uuid)
            AND ($5::varchar IS NULL OR fe.currency = $5)
        ),
        revenue AS (
          SELECT
            COALESCE(SUM(amount) FILTER (WHERE fa.type = 'revenue' AND es.side = 'credit'), 0) AS gross,
            COALESCE(SUM(amount) FILTER (WHERE fa.type = 'revenue' AND es.side = 'credit' AND es.effective_status = 'estimated'), 0) AS estimated,
            COALESCE(SUM(amount) FILTER (WHERE fa.type = 'revenue' AND es.side = 'credit' AND es.effective_status = 'confirmed'), 0) AS confirmed,
            COALESCE(SUM(amount) FILTER (WHERE fa.type = 'revenue' AND es.side = 'credit' AND es.effective_status = 'approved'), 0) AS approved,
            COALESCE(SUM(amount) FILTER (WHERE fa.type = 'revenue' AND es.side = 'credit' AND es.effective_status = 'payable'), 0) AS payable,
            COALESCE(SUM(amount) FILTER (WHERE fa.type = 'revenue' AND es.side = 'credit' AND es.effective_status = 'paid'), 0) AS paid,
            COALESCE(SUM(amount) FILTER (WHERE fa.type = 'revenue' AND es.side = 'credit' AND es.effective_status = 'cash_received'), 0) AS cash_received,
            COALESCE(SUM(amount) FILTER (WHERE fa.type = 'revenue' AND es.side = 'credit' AND es.effective_status IN ('approved','payable','paid')), 0) AS receivables
          FROM entry_status es
          JOIN finance_accounts fa ON fa.id = es.account_id AND fa.workspace_id = es.workspace_id
        ),
        direct_costs AS (
          SELECT COALESCE(SUM(es.amount), 0) AS total
          FROM entry_status es
          JOIN finance_accounts fa ON fa.id = es.account_id AND fa.workspace_id = es.workspace_id
          WHERE fa.type = 'expense' AND es.side = 'debit'
        ),
        cash AS (
          SELECT
            COALESCE(SUM(es.amount) FILTER (WHERE fa.type = 'revenue' AND es.side = 'credit' AND es.effective_status = 'cash_received'), 0) AS cash_in,
            COALESCE(SUM(es.amount) FILTER (WHERE fa.type = 'expense' AND es.side = 'debit' AND es.effective_status IN ('paid','cash_received')), 0) AS cash_out
          FROM entry_status es
          JOIN finance_accounts fa ON fa.id = es.account_id AND fa.workspace_id = es.workspace_id
        ),
        allocations AS (
          SELECT COALESCE(SUM(latest.amount), 0) AS total
          FROM (
            SELECT DISTINCT ON (fca.key, fca.period_start, fca.period_end, COALESCE(fca.asset_id, '00000000-0000-0000-0000-000000000000'::uuid)) fca.amount
            FROM finance_cost_allocations fca
            WHERE fca.workspace_id = $1 AND fca.status = 'approved'
              AND fca.period_start < $3 AND fca.period_end >= $2
              AND ($4::uuid IS NULL OR fca.asset_id IS NULL OR fca.asset_id = $4::uuid)
              AND ($5::varchar IS NULL OR fca.currency = $5)
            ORDER BY fca.key, fca.period_start, fca.period_end, COALESCE(fca.asset_id, '00000000-0000-0000-0000-000000000000'::uuid), fca.version DESC, fca.created_at DESC
          ) latest
        )
        SELECT
          revenue.gross::text AS revenue,
          revenue.estimated::text AS estimated,
          revenue.confirmed::text AS confirmed,
          revenue.approved::text AS approved,
          revenue.payable::text AS payable,
          revenue.paid::text AS paid,
          revenue.cash_received::text AS cash_received,
          direct_costs.total::text AS direct_costs,
          allocations.total::text AS allocated_costs,
          (revenue.gross - direct_costs.total)::text AS gross_profit,
          (revenue.gross - direct_costs.total - allocations.total)::text AS net_profit,
          CASE WHEN revenue.gross = 0 THEN '0'::text ELSE ROUND((revenue.gross - direct_costs.total) / revenue.gross, 6)::text END AS gross_margin,
          CASE WHEN revenue.gross = 0 THEN '0'::text ELSE ROUND((revenue.gross - direct_costs.total - allocations.total) / revenue.gross, 6)::text END AS net_margin,
          CASE WHEN revenue.gross = 0 THEN '0'::text ELSE ROUND((revenue.gross - direct_costs.total) / revenue.gross, 6)::text END AS contribution_margin,
          CASE WHEN revenue.gross = 0 THEN '0'::text ELSE ROUND((revenue.gross - direct_costs.total - allocations.total) / revenue.gross, 6)::text END AS operating_margin,
          (cash.cash_in - cash.cash_out)::text AS cashflow,
          revenue.receivables::text AS receivables
        FROM revenue CROSS JOIN direct_costs CROSS JOIN cash CROSS JOIN allocations
        `,
        [workspaceId, windowStart, windowEnd, query.assetId ?? null, query.currency ?? null],
      );
      return {
        workspaceId,
        assetId: query.assetId ?? null,
        currency: query.currency ?? 'XXX',
        windowStart: windowStart.toISOString(),
        windowEnd: windowEnd.toISOString(),
        revenue: {
          gross: result.revenue,
          estimated: result.estimated,
          confirmed: result.confirmed,
          approved: result.approved,
          payable: result.payable,
          paid: result.paid,
          cashReceived: result.cash_received,
        },
        directCosts: result.direct_costs,
        allocatedCosts: result.allocated_costs,
        grossProfit: result.gross_profit,
        netProfit: result.net_profit,
        grossMargin: result.gross_margin,
        netMargin: result.net_margin,
        contributionMargin: result.contribution_margin,
        operatingMargin: result.operating_margin,
        cashflow: result.cashflow,
        receivables: result.receivables,
      };
    });
  }
}
