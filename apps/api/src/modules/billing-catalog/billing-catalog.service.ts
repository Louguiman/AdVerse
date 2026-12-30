import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  AuditLog, BillingAccount, BillingCatalog, BillingEntitlement, BillingEvent, BillingInvoice,
  BillingMarketplaceProviderFlow, BillingPlan, BillingPrice, BillingRefund, BillingSubscription,
  BillingUsageRecord, OutboxEvent, withWorkspaceContext,
} from '@adverse/database';
import { toScaled } from '../billing/decimal';
import {
  CatalogStatusDto, CreateBillingCatalogDto, CreateBillingPlanDto, PlanStatusDto, CreateBillingPriceDto, CreateBillingRefundDto,
  CreateBillingSubscriptionDto, CreateEntitlementDto, CreateMarketplaceFlowDto, CreateUsageRecordDto,
  SubscriptionStatusDto,
} from './dto/billing-catalog.dto';

const TRANSITIONS: Record<string, string[]> = {
  draft: ['active', 'past_due', 'cancelled'],
  active: ['past_due', 'cancelled'],
  past_due: ['active', 'cancelled'],
  cancelled: [],
};

@Injectable()
export class BillingCatalogService {
  constructor(private readonly dataSource: DataSource) {}

  private async emit(m: any, workspaceId: string, actorId: string | undefined, action: string, aggregateType: string, aggregateId: string, payload: Record<string, unknown>) {
    await m.getRepository(BillingEvent).insert({ workspaceId, eventType: action, aggregateType, aggregateId, payload, createdBy: actorId ?? null });
    await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action, resourceType: aggregateType, resourceId: aggregateId, metadata: payload as any });
    await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: action, aggregateType, aggregateId, payload: { workspaceId, ...payload } } as any);
  }

  private conflict(err: unknown, message: string): never {
    const code = (err as { code?: string; driverError?: { code?: string } })?.driverError?.code ?? (err as { code?: string })?.code;
    if (code === '23505') throw new ConflictException(message);
    throw err;
  }

  listCatalogs(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(BillingCatalog).find({ where: { workspaceId } as any, order: { createdAt: 'DESC' } }));
  }

  async createCatalog(workspaceId: string, dto: CreateBillingCatalogDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      try {
        const row = await m.getRepository(BillingCatalog).save({
          workspaceId, catalogKind: dto.catalogKind, key: dto.key, name: dto.name,
          status: 'draft', metadata: dto.metadata ?? {},
        });
        await this.emit(m, workspaceId, actorId, 'billing.catalog_created', 'billing_catalog', row.id, { catalogKind: row.catalogKind, key: row.key });
        return row;
      } catch (err) { this.conflict(err, 'Billing catalog already exists'); }
    });
  }

  async updateCatalogStatus(workspaceId: string, id: string, dto: CatalogStatusDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(BillingCatalog);
      const row = await repo.findOne({ where: { id, workspaceId } as any });
      if (!row) throw new NotFoundException('Billing catalog not found');
      if (row.status === dto.status) throw new BadRequestException(`Already in status ${dto.status}`);
      const from = row.status;
      row.status = dto.status;
      const saved = await repo.save(row);
      await this.emit(m, workspaceId, actorId, 'billing.catalog_status_changed', 'billing_catalog', id, { from, to: dto.status });
      return saved;
    });
  }

  listPlans(workspaceId: string, catalogId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(BillingPlan).find({ where: { workspaceId, ...(catalogId ? { catalogId } : {}) } as any, order: { createdAt: 'DESC' } }));
  }

  async createPlan(workspaceId: string, dto: CreateBillingPlanDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const catalog = await m.getRepository(BillingCatalog).findOne({ where: { id: dto.catalogId, workspaceId } as any });
      if (!catalog) throw new NotFoundException('Billing catalog not found');
      if (catalog.status !== 'active') throw new BadRequestException('Billing catalog must be active');
      try {
        const row = await m.getRepository(BillingPlan).save({
          workspaceId, catalogId: catalog.id, key: dto.key, name: dto.name,
          status: 'draft', metadata: dto.metadata ?? {},
        });
        await this.emit(m, workspaceId, actorId, 'billing.plan_created', 'billing_plan', row.id, { catalogId: catalog.id, catalogKind: catalog.catalogKind, key: row.key });
        return row;
      } catch (err) { this.conflict(err, 'Billing plan already exists'); }
    });
  }

  async updatePlanStatus(workspaceId: string, id: string, dto: PlanStatusDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(BillingPlan);
      const row = await repo.findOne({ where: { id, workspaceId } as any });
      if (!row) throw new NotFoundException('Billing plan not found');
      if (row.status === dto.status) throw new BadRequestException(`Already in status ${dto.status}`);
      if (dto.status === 'active') {
        const catalog = await m.getRepository(BillingCatalog).findOne({ where: { id: row.catalogId, workspaceId } as any });
        if (!catalog || catalog.status !== 'active') throw new BadRequestException('Billing catalog must be active');
      }
      const from = row.status;
      row.status = dto.status;
      const saved = await repo.save(row);
      await this.emit(m, workspaceId, actorId, 'billing.plan_status_changed', 'billing_plan', id, { from, to: dto.status });
      return saved;
    });
  }

  listPrices(workspaceId: string, planId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(BillingPrice).find({ where: { workspaceId, ...(planId ? { planId } : {}) } as any, order: { createdAt: 'DESC' } }));
  }

  async createPrice(workspaceId: string, dto: CreateBillingPriceDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const plan = await m.getRepository(BillingPlan).findOne({ where: { id: dto.planId, workspaceId } as any });
      if (!plan) throw new NotFoundException('Billing plan not found');
      if (plan.status !== 'active') throw new BadRequestException('Billing plan must be active');
      try {
        const row = await m.getRepository(BillingPrice).save({
          workspaceId, planId: plan.id, key: dto.key, amount: dto.amount,
          currency: dto.currency ?? 'USD', billingInterval: dto.billingInterval, status: 'active',
        });
        await this.emit(m, workspaceId, actorId, 'billing.price_created', 'billing_price', row.id, { planId: plan.id, amount: row.amount, currency: row.currency });
        return row;
      } catch (err) { this.conflict(err, 'Billing price already exists'); }
    });
  }

  listSubscriptions(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(BillingSubscription).find({ where: { workspaceId } as any, order: { createdAt: 'DESC' } }));
  }

  async createSubscription(workspaceId: string, dto: CreateBillingSubscriptionDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const plan = await m.getRepository(BillingPlan).findOne({ where: { id: dto.planId, workspaceId } as any });
      if (!plan) throw new NotFoundException('Billing plan not found');
      const price = await m.getRepository(BillingPrice).findOne({ where: { id: dto.priceId, workspaceId, planId: plan.id } as any });
      if (!price || price.status !== 'active') throw new BadRequestException('Active price not found for plan');
      const catalog = await m.getRepository(BillingCatalog).findOne({ where: { id: plan.catalogId, workspaceId } as any });
      if (!catalog || catalog.status !== 'active') throw new BadRequestException('Billing catalog must be active');
      if (dto.startsAt && dto.endsAt && new Date(dto.endsAt) <= new Date(dto.startsAt)) throw new BadRequestException('endsAt must be after startsAt');
      let accountId: string | null = null;
      if (catalog.catalogKind === 'saas_billing') {
        if (!dto.billingAccountId) throw new BadRequestException('billingAccountId is required for SaaS billing subscriptions');
        const account = await m.getRepository(BillingAccount).findOne({ where: { id: dto.billingAccountId, workspaceId } as any });
        if (!account) throw new NotFoundException('Billing account not found');
        accountId = account.id;
      } else if (dto.billingAccountId) {
        throw new BadRequestException('Property monetization subscriptions cannot reference a SaaS billing account');
      }
      const row = await m.getRepository(BillingSubscription).save({
        workspaceId, planId: plan.id, priceId: price.id, billingAccountId: accountId,
        status: 'draft', startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
        endsAt: dto.endsAt ? new Date(dto.endsAt) : null, metadata: dto.metadata ?? {},
      });
      await this.emit(m, workspaceId, actorId, 'billing.subscription_created', 'billing_subscription', row.id, { planId: plan.id, priceId: price.id, catalogKind: catalog.catalogKind });
      return row;
    });
  }

  async updateSubscriptionStatus(workspaceId: string, id: string, dto: SubscriptionStatusDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(BillingSubscription);
      const row = await repo.findOne({ where: { id, workspaceId } as any });
      if (!row) throw new NotFoundException('Billing subscription not found');
      if (dto.status === row.status) throw new BadRequestException(`Already in status ${dto.status}`);
      if (!(TRANSITIONS[row.status] ?? []).includes(dto.status)) throw new BadRequestException(`Invalid subscription transition: ${row.status} -> ${dto.status}`);
      const from = row.status;
      row.status = dto.status;
      if (dto.status === 'cancelled') row.cancelledAt = new Date();
      const saved = await repo.save(row);
      await this.emit(m, workspaceId, actorId, 'billing.subscription_status_changed', 'billing_subscription', id, { from, to: dto.status });
      return saved;
    });
  }

  listEntitlements(workspaceId: string, subscriptionId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(BillingEntitlement).find({ where: { workspaceId, ...(subscriptionId ? { subscriptionId } : {}) } as any, order: { createdAt: 'DESC' } }));
  }

  async createEntitlement(workspaceId: string, subscriptionId: string, dto: CreateEntitlementDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const sub = await m.getRepository(BillingSubscription).findOne({ where: { id: subscriptionId, workspaceId } as any });
      if (!sub) throw new NotFoundException('Billing subscription not found');
      if (sub.status !== 'active') throw new BadRequestException('Subscription must be active');
      try {
        const row = await m.getRepository(BillingEntitlement).save({
          workspaceId, subscriptionId: sub.id, featureKey: dto.featureKey,
          limitValue: dto.limitValue ?? null, status: 'active',
        });
        await this.emit(m, workspaceId, actorId, 'billing.entitlement_created', 'billing_entitlement', row.id, { subscriptionId: sub.id, featureKey: row.featureKey });
        return row;
      } catch (err) { this.conflict(err, 'Entitlement already exists'); }
    });
  }

  listUsage(workspaceId: string, subscriptionId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(BillingUsageRecord).find({ where: { workspaceId, ...(subscriptionId ? { subscriptionId } : {}) } as any, order: { createdAt: 'DESC' } }));
  }

  async usageSummary(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const rows = await m.query(
        `SELECT subscription_id, feature_key, SUM(quantity)::bigint AS total_quantity
           FROM billing_usage_records WHERE workspace_id = $1
          GROUP BY subscription_id, feature_key ORDER BY subscription_id, feature_key`,
        [workspaceId],
      );
      return rows.map((r: Record<string, unknown>) => ({
        subscriptionId: r.subscription_id,
        featureKey: r.feature_key,
        totalQuantity: Number(r.total_quantity),
      }));
    });
  }

  async createUsageRecord(workspaceId: string, dto: CreateUsageRecordDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(BillingUsageRecord);
      const existing = await repo.findOne({ where: { workspaceId, idempotencyKey: dto.idempotencyKey } as any });
      if (existing) return existing;
      const periodStart = new Date(dto.periodStart);
      const periodEnd = new Date(dto.periodEnd);
      if (Number.isNaN(periodStart.getTime()) || Number.isNaN(periodEnd.getTime()) || periodEnd <= periodStart) {
        throw new BadRequestException('periodEnd must be after periodStart');
      }
      const sub = await m.getRepository(BillingSubscription).findOne({ where: { id: dto.subscriptionId, workspaceId } as any });
      if (!sub) throw new NotFoundException('Billing subscription not found');
      if (sub.status !== 'active') throw new BadRequestException('Subscription must be active');
      const entitlement = await m.getRepository(BillingEntitlement).findOne({ where: { workspaceId, subscriptionId: sub.id, featureKey: dto.featureKey, status: 'active' } as any });
      if (!entitlement) throw new BadRequestException('Active entitlement not found for feature');
      if (entitlement.limitValue !== null) {
        const used = await m.query(
          `SELECT COALESCE(SUM(quantity), 0)::bigint AS total FROM billing_usage_records
            WHERE workspace_id = $1 AND subscription_id = $2 AND feature_key = $3`,
          [workspaceId, sub.id, dto.featureKey],
        );
        if (Number(used[0].total) + dto.quantity > entitlement.limitValue) throw new BadRequestException('Entitlement limit exceeded');
      }
      try {
        const row = await repo.save({
          workspaceId, subscriptionId: sub.id, entitlementId: entitlement.id, featureKey: dto.featureKey,
          quantity: dto.quantity, periodStart, periodEnd, idempotencyKey: dto.idempotencyKey,
          metadata: dto.metadata ?? {},
        });
        await this.emit(m, workspaceId, actorId, 'billing.usage_recorded', 'billing_usage_record', row.id, { subscriptionId: sub.id, featureKey: row.featureKey, quantity: row.quantity });
        return row;
      } catch (err) { this.conflict(err, 'Usage record already exists'); }
    });
  }

  listRefunds(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(BillingRefund).find({ where: { workspaceId } as any, order: { createdAt: 'DESC' } }));
  }

  async createRefund(workspaceId: string, dto: CreateBillingRefundDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const invoice = await m.getRepository(BillingInvoice).findOne({ where: { id: dto.billingInvoiceId, workspaceId } as any });
      if (!invoice) throw new NotFoundException('Billing invoice not found');
      if (dto.currency && dto.currency !== invoice.currency) throw new BadRequestException('Refund currency must match invoice currency');
      const existing = await m.getRepository(BillingRefund).find({ where: { workspaceId, billingInvoiceId: invoice.id, status: 'issued' } as any });
      const issuedTotal = existing.reduce((sum, r) => sum + toScaled(String(r.amount)), 0n);
      const requested = toScaled(dto.amount);
      if (issuedTotal + requested > toScaled(String(invoice.total))) throw new BadRequestException('Refund amount exceeds invoice total');
      const row = await m.getRepository(BillingRefund).save({
        workspaceId, billingInvoiceId: invoice.id, amount: dto.amount,
        currency: invoice.currency, reason: dto.reason, status: 'issued', createdBy: actorId ?? null,
      });
      await this.emit(m, workspaceId, actorId, 'billing.refund_issued', 'billing_refund', row.id, { billingInvoiceId: invoice.id, amount: row.amount, currency: row.currency });
      return row;
    });
  }

  listEvents(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(BillingEvent).find({ where: { workspaceId } as any, order: { createdAt: 'DESC' }, take: 200 }));
  }

  listMarketplaceFlows(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(BillingMarketplaceProviderFlow).find({ where: { workspaceId } as any, order: { createdAt: 'DESC' } }));
  }

  async createMarketplaceFlow(workspaceId: string, dto: CreateMarketplaceFlowDto & Record<string, unknown>, actorId?: string) {
    for (const key of Object.keys(dto)) {
      if (dto[key] === undefined || dto[key] === null) continue;
      if (/custody|escrow|stored_?value/i.test(key)) {
        throw new BadRequestException('Custody, escrow, and stored-value flows are prohibited');
      }
    }
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      try {
        const row = await m.getRepository(BillingMarketplaceProviderFlow).save({
          workspaceId, providerKey: dto.providerKey, flowType: 'licensed_provider',
          licenseRef: dto.licenseRef, status: 'active', custodyProhibited: true, metadata: dto.metadata ?? {},
        });
        await this.emit(m, workspaceId, actorId, 'billing.marketplace_flow_created', 'billing_marketplace_provider_flow', row.id, { providerKey: row.providerKey, licenseRef: row.licenseRef, custodyProhibited: true });
        return row;
      } catch (err) { this.conflict(err, 'Marketplace provider flow already exists'); }
    });
  }
}
