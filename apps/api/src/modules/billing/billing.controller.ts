import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { resolvePagination, setPaginationHeaders } from '../../common/pagination/pagination';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { BillingService } from './billing.service';
import { UpsertBillingAccountDto } from './dto/billing-account.dto';
import {
  CreateBillingInvoiceDto,
  FailBillingPaymentDto,
  ListBillingInvoicesDto,
  VoidBillingInvoiceDto,
} from './dto/billing-invoice.dto';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('tenant/billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get('providers')
  @RequirePermissions(PERMISSIONS.BILLING_READ)
  listProviders() {
    return this.billing.listProviders();
  }

  @Get('usage')
  @RequirePermissions(PERMISSIONS.BILLING_READ)
  getUsage(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser) {
    return this.billing.getUsage(ws, user.userId);
  }

  @Get('account')
  @RequirePermissions(PERMISSIONS.BILLING_READ)
  getAccount(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser) {
    return this.billing.getAccount(ws, user.userId);
  }

  @Post('account')
  @RequirePermissions(PERMISSIONS.BILLING_MANAGE)
  upsertAccount(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: UpsertBillingAccountDto) {
    return this.billing.upsertAccount(ws, dto, user.userId);
  }

  @Get('invoices')
  @RequirePermissions(PERMISSIONS.BILLING_READ)
  async listInvoices(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Query() dto: ListBillingInvoicesDto, @Res({ passthrough: true }) res: Response) {
    const pagination = resolvePagination(dto, {
      allowedSort: { createdAt: 'createdAt', status: 'status' },
      defaultSort: 'createdAt',
    });
    const [rows, total] = await this.billing.listInvoices(ws, user.userId, dto, pagination);
    setPaginationHeaders(res, total, pagination);
    return rows;
  }

  @Post('invoices')
  @RequirePermissions(PERMISSIONS.BILLING_MANAGE)
  createInvoice(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateBillingInvoiceDto) {
    return this.billing.createInvoice(ws, dto, user.userId);
  }

  @Get('invoices/:invoiceId')
  @RequirePermissions(PERMISSIONS.BILLING_READ)
  getInvoice(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
  ) {
    return this.billing.getInvoice(ws, invoiceId, user.userId);
  }

  @Post('invoices/:invoiceId/finalize')
  @RequirePermissions(PERMISSIONS.BILLING_MANAGE)
  finalizeInvoice(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
  ) {
    return this.billing.finalizeInvoice(ws, invoiceId, user.userId);
  }

  @Post('invoices/:invoiceId/pay')
  @RequirePermissions(PERMISSIONS.BILLING_MANAGE)
  payInvoice(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
  ) {
    return this.billing.payInvoice(ws, invoiceId, user.userId);
  }

  @Post('invoices/:invoiceId/payment-failed')
  @RequirePermissions(PERMISSIONS.BILLING_MANAGE)
  failInvoicePayment(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
    @Body() dto: FailBillingPaymentDto,
  ) {
    return this.billing.failInvoicePayment(ws, invoiceId, dto, user.userId);
  }

  @Post('invoices/:invoiceId/retry')
  @RequirePermissions(PERMISSIONS.BILLING_MANAGE)
  retryInvoicePayment(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
  ) {
    return this.billing.retryInvoicePayment(ws, invoiceId, user.userId);
  }

  @Patch('invoices/:invoiceId/void')
  @RequirePermissions(PERMISSIONS.BILLING_MANAGE)
  voidInvoice(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
    @Body() dto: VoidBillingInvoiceDto,
  ) {
    return this.billing.voidInvoice(ws, invoiceId, dto, user.userId);
  }

  @Get('dunning')
  @RequirePermissions(PERMISSIONS.BILLING_READ)
  listDunning(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser) {
    return this.billing.listDunning(ws, user.userId);
  }
}
