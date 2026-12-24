import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, FindOptionsWhere, QueryFailedError } from 'typeorm';
import {
  AuditLog,
  BillingAccount,
  BillingAccountStatus,
  BillingDunningState,
  BillingDunningStatus,
  BillingInvoice,
  BillingInvoiceLine,
  BillingInvoiceStatus,
  BillingPaymentAttempt,
  BillingPaymentStatus,
  OutboxEvent,
  withWorkspaceContext,
} from '@adverse/database';
import { findOptionsForPagination, type ResolvedPagination } from '../../common/pagination/pagination';
import type { CreateBillingInvoiceDto, FailBillingPaymentDto, ListBillingInvoicesDto, VoidBillingInvoiceDto } from './dto/billing-invoice.dto';
import type { UpsertBillingAccountDto } from './dto/billing-account.dto';
import { fromScaled, multiplyQuantity, sumDecimals, toScaled } from './decimal';
import { getBillingProvider, listBillingProviders } from './providers/provider';
import { TenantService } from '../tenant/tenant.service';

@Injectable()
export class BillingService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly tenant: TenantService,
  ) {}

  listProviders() {
    return listBillingProviders();
  }

  getUsage(workspaceId: string, userId: string) {
    return this.tenant.listQuotas(workspaceId, userId);
  }

  getAccount(workspaceId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, (manager) =>
      manager.getRepository(BillingAccount).findOne({ where: { workspaceId } }),
    );
  }

  async upsertAccount(workspaceId: string, dto: UpsertBillingAccountDto, userId: string) {
    const providerKey = dto.providerKey ?? 'manual';
    getBillingProvider(providerKey);
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const repository = manager.getRepository(BillingAccount);
      let account = await repository.findOne({ where: { workspaceId } });
      if (account && account.providerKey !== providerKey) throw new ConflictException('Billing provider cannot be changed');
      if (!account) {
        account = repository.create({
          workspaceId,
          providerKey,
          externalCustomerId: null,
          billingEmail: null,
          currency: 'USD',
          status: BillingAccountStatus.ACTIVE,
          metadata: {},
        });
      }
      if (dto.billingEmail !== undefined) account.billingEmail = dto.billingEmail.toLowerCase();
      if (dto.currency !== undefined) account.currency = dto.currency.toUpperCase();
      if (dto.status !== undefined) account.status = dto.status;
      if (dto.metadata !== undefined) account.metadata = dto.metadata;
      const saved = await repository.save(account);
      await this.audit(manager, workspaceId, userId, 'billing.account_updated', 'billing_account', saved.id, {
        providerKey: saved.providerKey,
        currency: saved.currency,
        status: saved.status,
      });
      return saved;
    });
  }

  async createInvoice(workspaceId: string, dto: CreateBillingInvoiceDto, userId: string) {
    try {
      return await withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
        const account = await manager.getRepository(BillingAccount).findOne({ where: { workspaceId } });
        if (!account) throw new BadRequestException('Billing account not configured');
        const lines = dto.lines.map((line) => ({
          description: line.description,
          quantity: line.quantity,
          unitAmount: line.unitAmount,
          amount: multiplyQuantity(line.unitAmount, line.quantity),
          metadata: line.metadata ?? {},
        }));
        const subtotal = sumDecimals(lines.map((line) => line.amount));
        const tax = fromScaled(toScaled(dto.taxAmount ?? '0'));
        const total = sumDecimals([subtotal, tax]);
        const invoices = manager.getRepository(BillingInvoice);
        const invoice = await invoices.save(invoices.create({
          workspaceId,
          accountId: account.id,
          providerKey: account.providerKey,
          providerInvoiceId: null,
          number: dto.number,
          status: BillingInvoiceStatus.DRAFT,
          currency: (dto.currency ?? account.currency).toUpperCase(),
          subtotal,
          tax,
          total,
          amountPaid: '0.000000',
          amountDue: total,
          planKey: dto.planKey ?? null,
          periodStart: dto.periodStart ? new Date(dto.periodStart) : null,
          periodEnd: dto.periodEnd ? new Date(dto.periodEnd) : null,
          dueAt: dto.dueAt ? new Date(dto.dueAt) : null,
          paidAt: null,
          voidedAt: null,
          metadata: dto.metadata ?? {},
        }));
        const lineRepository = manager.getRepository(BillingInvoiceLine);
        const savedLines = await lineRepository.save(lines.map((line) => lineRepository.create({
          workspaceId,
          invoiceId: invoice.id,
          ...line,
        })));
        await this.audit(manager, workspaceId, userId, 'billing.invoice_created', 'billing_invoice', invoice.id, {
          number: invoice.number,
          total: invoice.total,
          currency: invoice.currency,
        });
        return { ...invoice, lines: savedLines };
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Billing invoice number already exists');
      throw error;
    }
  }

  listInvoices(workspaceId: string, userId: string, dto: ListBillingInvoicesDto, pagination: ResolvedPagination) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, (manager) => {
      const where: FindOptionsWhere<BillingInvoice> = { workspaceId };
      if (dto.status) where.status = dto.status;
      return manager.getRepository(BillingInvoice).findAndCount({
        where,
        ...findOptionsForPagination(pagination),
      });
    });
  }

  getInvoice(workspaceId: string, invoiceId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const invoice = await this.findInvoice(manager, workspaceId, invoiceId);
      const [lines, paymentAttempts, dunning] = await Promise.all([
        manager.getRepository(BillingInvoiceLine).find({ where: { workspaceId, invoiceId }, order: { createdAt: 'ASC' } }),
        manager.getRepository(BillingPaymentAttempt).find({ where: { workspaceId, invoiceId }, order: { attemptedAt: 'DESC' } }),
        manager.getRepository(BillingDunningState).findOne({ where: { workspaceId, invoiceId } }),
      ]);
      return { ...invoice, lines, paymentAttempts, dunning };
    });
  }

  finalizeInvoice(workspaceId: string, invoiceId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const invoices = manager.getRepository(BillingInvoice);
      const invoice = await this.findInvoice(manager, workspaceId, invoiceId);
      if (invoice.status !== BillingInvoiceStatus.DRAFT) throw new ConflictException('Only draft invoices can be finalized');
      const provider = getBillingProvider(invoice.providerKey);
      const external = await provider.createInvoice({
        workspaceId,
        invoiceId: invoice.id,
        number: invoice.number,
        currency: invoice.currency,
        total: invoice.total,
      });
      invoice.providerInvoiceId = external.providerInvoiceId;
      invoice.status = BillingInvoiceStatus.OPEN;
      if (!invoice.dueAt) invoice.dueAt = new Date(Date.now() + 7 * 86_400_000);
      const saved = await invoices.save(invoice);
      await this.audit(manager, workspaceId, userId, 'billing.invoice_finalized', 'billing_invoice', saved.id, {
        providerKey: saved.providerKey,
        providerInvoiceId: saved.providerInvoiceId,
        total: saved.total,
      });
      await this.emit(manager, workspaceId, 'billing.invoice.finalized', 'billing_invoice', saved.id, {
        workspaceId,
        invoiceId: saved.id,
        providerKey: saved.providerKey,
        providerInvoiceId: saved.providerInvoiceId,
        total: saved.total,
        currency: saved.currency,
      });
      return saved;
    });
  }

  payInvoice(workspaceId: string, invoiceId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const invoice = await this.findInvoice(manager, workspaceId, invoiceId);
      if (invoice.status !== BillingInvoiceStatus.OPEN) throw new ConflictException('Only open invoices can be paid');
      return this.attemptPayment(manager, invoice, userId);
    });
  }

  retryInvoicePayment(workspaceId: string, invoiceId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const invoice = await this.findInvoice(manager, workspaceId, invoiceId);
      if (invoice.status !== BillingInvoiceStatus.OPEN) throw new ConflictException('Only open invoices can be retried');
      const dunning = await manager.getRepository(BillingDunningState).findOne({ where: { workspaceId, invoiceId } });
      if (!dunning) throw new BadRequestException('No dunning state for this invoice');
      if (dunning.status === BillingDunningStatus.RESOLVED) throw new ConflictException('Dunning is already resolved');
      return this.attemptPayment(manager, invoice, userId);
    });
  }

  failInvoicePayment(workspaceId: string, invoiceId: string, dto: FailBillingPaymentDto, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const invoice = await this.findInvoice(manager, workspaceId, invoiceId);
      if (invoice.status !== BillingInvoiceStatus.OPEN) throw new ConflictException('Only open invoices can fail payment');
      const attempts = manager.getRepository(BillingPaymentAttempt);
      const attempt = await attempts.save(attempts.create({
        workspaceId,
        invoiceId,
        providerKey: invoice.providerKey,
        status: BillingPaymentStatus.FAILED,
        amount: invoice.amountDue,
        providerPaymentId: null,
        failureCode: dto.failureCode,
        failureMessage: dto.failureMessage ?? null,
        attemptedAt: new Date(),
        metadata: {},
      }));
      await this.audit(manager, workspaceId, userId, 'billing.payment_failed', 'billing_invoice', invoice.id, {
        paymentAttemptId: attempt.id,
        failureCode: dto.failureCode,
      });
      await this.emit(manager, workspaceId, 'billing.payment.failed', 'billing_invoice', invoice.id, {
        workspaceId,
        invoiceId: invoice.id,
        paymentAttemptId: attempt.id,
        failureCode: dto.failureCode,
        failureMessage: dto.failureMessage ?? null,
      });
      const dunning = await this.recordDunningFailure(manager, invoice, dto.failureCode, dto.failureMessage ?? '', userId);
      return { invoice, paymentAttempt: attempt, dunning };
    });
  }

  voidInvoice(workspaceId: string, invoiceId: string, dto: VoidBillingInvoiceDto, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const invoices = manager.getRepository(BillingInvoice);
      const invoice = await this.findInvoice(manager, workspaceId, invoiceId);
      if (invoice.status === BillingInvoiceStatus.PAID) throw new ConflictException('Paid invoices cannot be voided');
      if (invoice.status === BillingInvoiceStatus.VOID) throw new ConflictException('Invoice is already void');
      invoice.status = BillingInvoiceStatus.VOID;
      invoice.voidedAt = new Date();
      const saved = await invoices.save(invoice);
      const dunning = await manager.getRepository(BillingDunningState).findOne({ where: { workspaceId, invoiceId } });
      if (dunning && dunning.status !== BillingDunningStatus.RESOLVED) {
        dunning.status = BillingDunningStatus.RESOLVED;
        dunning.resolvedAt = new Date();
        dunning.nextRetryAt = null;
        await manager.getRepository(BillingDunningState).save(dunning);
      }
      await this.audit(manager, workspaceId, userId, 'billing.invoice_voided', 'billing_invoice', saved.id, {
        reason: dto.reason ?? null,
      });
      await this.emit(manager, workspaceId, 'billing.invoice.voided', 'billing_invoice', saved.id, {
        workspaceId,
        invoiceId: saved.id,
        reason: dto.reason ?? null,
      });
      return saved;
    });
  }

  listDunning(workspaceId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, (manager) =>
      manager.getRepository(BillingDunningState).find({ where: { workspaceId }, order: { createdAt: 'DESC' } }),
    );
  }

  private async attemptPayment(manager: EntityManager, invoice: BillingInvoice, userId: string) {
    const provider = getBillingProvider(invoice.providerKey);
    const attempts = manager.getRepository(BillingPaymentAttempt);
    const attempt = await attempts.save(attempts.create({
      workspaceId: invoice.workspaceId,
      invoiceId: invoice.id,
      providerKey: invoice.providerKey,
      status: BillingPaymentStatus.PENDING,
      amount: invoice.amountDue,
      providerPaymentId: null,
      failureCode: null,
      failureMessage: null,
      attemptedAt: new Date(),
      metadata: {},
    }));
    const result = await provider.chargeInvoice({
      workspaceId: invoice.workspaceId,
      invoiceId: invoice.id,
      amount: invoice.amountDue,
      currency: invoice.currency,
    });
    if (result.status === 'succeeded') {
      attempt.status = BillingPaymentStatus.SUCCEEDED;
      attempt.providerPaymentId = result.providerPaymentId;
      const savedAttempt = await attempts.save(attempt);
      const invoices = manager.getRepository(BillingInvoice);
      invoice.status = BillingInvoiceStatus.PAID;
      invoice.amountPaid = invoice.total;
      invoice.amountDue = '0.000000';
      invoice.paidAt = new Date();
      const savedInvoice = await invoices.save(invoice);
      const dunningRepository = manager.getRepository(BillingDunningState);
      const dunning = await dunningRepository.findOne({ where: { workspaceId: invoice.workspaceId, invoiceId: invoice.id } });
      let savedDunning = dunning;
      if (dunning && dunning.status !== BillingDunningStatus.RESOLVED) {
        dunning.status = BillingDunningStatus.RESOLVED;
        dunning.resolvedAt = new Date();
        dunning.nextRetryAt = null;
        savedDunning = await dunningRepository.save(dunning);
      }
      await this.audit(manager, invoice.workspaceId, userId, 'billing.invoice_paid', 'billing_invoice', savedInvoice.id, {
        paymentAttemptId: savedAttempt.id,
        amount: savedInvoice.total,
        currency: savedInvoice.currency,
      });
      await this.emit(manager, invoice.workspaceId, 'billing.invoice.paid', 'billing_invoice', savedInvoice.id, {
        workspaceId: invoice.workspaceId,
        invoiceId: savedInvoice.id,
        paymentAttemptId: savedAttempt.id,
        amount: savedInvoice.total,
        currency: savedInvoice.currency,
      });
      return { invoice: savedInvoice, paymentAttempt: savedAttempt, dunning: savedDunning };
    }
    attempt.status = BillingPaymentStatus.FAILED;
    attempt.failureCode = result.failureCode;
    attempt.failureMessage = result.failureMessage;
    const savedAttempt = await attempts.save(attempt);
    await this.audit(manager, invoice.workspaceId, userId, 'billing.payment_failed', 'billing_invoice', invoice.id, {
      paymentAttemptId: savedAttempt.id,
      failureCode: result.failureCode,
    });
    await this.emit(manager, invoice.workspaceId, 'billing.payment.failed', 'billing_invoice', invoice.id, {
      workspaceId: invoice.workspaceId,
      invoiceId: invoice.id,
      paymentAttemptId: savedAttempt.id,
      failureCode: result.failureCode,
      failureMessage: result.failureMessage,
    });
    const dunning = await this.recordDunningFailure(manager, invoice, result.failureCode, result.failureMessage, userId);
    return { invoice, paymentAttempt: savedAttempt, dunning };
  }

  private async recordDunningFailure(
    manager: EntityManager,
    invoice: BillingInvoice,
    failureCode: string,
    failureMessage: string,
    userId: string,
  ) {
    const repository = manager.getRepository(BillingDunningState);
    let dunning = await repository.findOne({ where: { workspaceId: invoice.workspaceId, invoiceId: invoice.id } });
    if (!dunning) {
      dunning = repository.create({
        workspaceId: invoice.workspaceId,
        invoiceId: invoice.id,
        status: BillingDunningStatus.RETRYING,
        stage: 1,
        attempts: 0,
        maxAttempts: 3,
        nextRetryAt: null,
        lastError: null,
        resolvedAt: null,
        metadata: {},
      });
    }
    dunning.attempts += 1;
    dunning.lastError = `${failureCode}: ${failureMessage}`;
    if (dunning.attempts >= dunning.maxAttempts) {
      dunning.status = BillingDunningStatus.EXHAUSTED;
      dunning.stage = dunning.maxAttempts;
      dunning.nextRetryAt = null;
    } else {
      dunning.status = BillingDunningStatus.RETRYING;
      dunning.stage = dunning.attempts + 1;
      dunning.nextRetryAt = new Date(Date.now() + dunning.attempts * 86_400_000);
    }
    const saved = await repository.save(dunning);
    const eventType = saved.status === BillingDunningStatus.EXHAUSTED
      ? 'billing.dunning.exhausted'
      : 'billing.dunning.retry_scheduled';
    await this.audit(manager, invoice.workspaceId, userId, 'billing.dunning_updated', 'billing_dunning_state', saved.id, {
      invoiceId: saved.invoiceId,
      status: saved.status,
      stage: saved.stage,
      attempts: saved.attempts,
    });
    await this.emit(manager, invoice.workspaceId, eventType, 'billing_dunning_state', saved.id, {
      workspaceId: invoice.workspaceId,
      invoiceId: saved.invoiceId,
      status: saved.status,
      stage: saved.stage,
      attempts: saved.attempts,
      nextRetryAt: saved.nextRetryAt?.toISOString() ?? null,
    });
    return saved;
  }

  private async findInvoice(manager: EntityManager, workspaceId: string, invoiceId: string): Promise<BillingInvoice> {
    const invoice = await manager.getRepository(BillingInvoice).findOne({ where: { id: invoiceId, workspaceId } });
    if (!invoice) throw new NotFoundException('Billing invoice not found');
    return invoice;
  }

  private async audit(
    manager: EntityManager,
    workspaceId: string,
    actorId: string | undefined,
    action: string,
    resourceType: string,
    resourceId: string,
    metadata: Record<string, unknown>,
  ) {
    await manager.getRepository(AuditLog).insert({
      workspaceId,
      actorId: actorId ?? null,
      action,
      resourceType,
      resourceId,
      metadata: metadata as any,
      ipAddress: null,
    });
  }

  private async emit(
    manager: EntityManager,
    workspaceId: string,
    eventType: string,
    aggregateType: string,
    aggregateId: string,
    payload: Record<string, unknown>,
  ) {
    await manager.getRepository(OutboxEvent).insert({
      workspaceId,
      eventType,
      aggregateType,
      aggregateId,
      payload: payload as any,
      publishedAt: null,
      processedAt: null,
      attempts: 0,
      lastError: null,
      deadLetteredAt: null,
      deadLetterReason: null,
      createdAt: new Date(),
    });
  }
}

function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const code = (error.driverError as { code?: string } | undefined)?.code;
  return code === '23505';
}
