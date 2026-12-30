import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { BillingCatalogService } from './billing-catalog.service';
import {
  CatalogStatusDto, CreateBillingCatalogDto, CreateBillingPlanDto, PlanStatusDto, CreateBillingPriceDto, CreateBillingRefundDto,
  CreateBillingSubscriptionDto, CreateEntitlementDto, CreateMarketplaceFlowDto, CreateUsageRecordDto,
  SubscriptionStatusDto,
} from './dto/billing-catalog.dto';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('billing/catalog')
export class BillingCatalogController {
  constructor(private readonly service: BillingCatalogService) {}

  @Get('catalogs')
  @RequirePermissions(PERMISSIONS.BILLING_READ)
  catalogs(@WorkspaceId() ws: string) { return this.service.listCatalogs(ws); }

  @Post('catalogs')
  @RequirePermissions(PERMISSIONS.BILLING_MANAGE)
  createCatalog(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Body() dto: CreateBillingCatalogDto) { return this.service.createCatalog(ws, dto, u.userId); }

  @Post('catalogs/:id/status')
  @RequirePermissions(PERMISSIONS.BILLING_MANAGE)
  catalogStatus(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: CatalogStatusDto) { return this.service.updateCatalogStatus(ws, id, dto, u.userId); }

  @Get('plans')
  @RequirePermissions(PERMISSIONS.BILLING_READ)
  plans(@WorkspaceId() ws: string, @Query('catalogId') catalogId?: string) { return this.service.listPlans(ws, catalogId); }

  @Post('plans')
  @RequirePermissions(PERMISSIONS.BILLING_MANAGE)
  createPlan(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Body() dto: CreateBillingPlanDto) { return this.service.createPlan(ws, dto, u.userId); }

  @Post('plans/:id/status')
  @RequirePermissions(PERMISSIONS.BILLING_MANAGE)
  planStatus(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: PlanStatusDto) { return this.service.updatePlanStatus(ws, id, dto, u.userId); }

  @Get('prices')
  @RequirePermissions(PERMISSIONS.BILLING_READ)
  prices(@WorkspaceId() ws: string, @Query('planId') planId?: string) { return this.service.listPrices(ws, planId); }

  @Post('prices')
  @RequirePermissions(PERMISSIONS.BILLING_MANAGE)
  createPrice(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Body() dto: CreateBillingPriceDto) { return this.service.createPrice(ws, dto, u.userId); }

  @Get('subscriptions')
  @RequirePermissions(PERMISSIONS.BILLING_READ)
  subscriptions(@WorkspaceId() ws: string) { return this.service.listSubscriptions(ws); }

  @Post('subscriptions')
  @RequirePermissions(PERMISSIONS.BILLING_MANAGE)
  createSubscription(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Body() dto: CreateBillingSubscriptionDto) { return this.service.createSubscription(ws, dto, u.userId); }

  @Post('subscriptions/:id/status')
  @RequirePermissions(PERMISSIONS.BILLING_MANAGE)
  subscriptionStatus(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: SubscriptionStatusDto) { return this.service.updateSubscriptionStatus(ws, id, dto, u.userId); }

  @Get('entitlements')
  @RequirePermissions(PERMISSIONS.BILLING_READ)
  entitlements(@WorkspaceId() ws: string, @Query('subscriptionId') subscriptionId?: string) { return this.service.listEntitlements(ws, subscriptionId); }

  @Post('subscriptions/:id/entitlements')
  @RequirePermissions(PERMISSIONS.BILLING_MANAGE)
  createEntitlement(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: CreateEntitlementDto) { return this.service.createEntitlement(ws, id, dto, u.userId); }

  @Get('usage')
  @RequirePermissions(PERMISSIONS.BILLING_READ)
  usage(@WorkspaceId() ws: string, @Query('subscriptionId') subscriptionId?: string) { return this.service.listUsage(ws, subscriptionId); }

  @Get('usage/summary')
  @RequirePermissions(PERMISSIONS.BILLING_READ)
  usageSummary(@WorkspaceId() ws: string) { return this.service.usageSummary(ws); }

  @Post('usage')
  @RequirePermissions(PERMISSIONS.BILLING_MANAGE)
  createUsage(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Body() dto: CreateUsageRecordDto) { return this.service.createUsageRecord(ws, dto, u.userId); }

  @Get('refunds')
  @RequirePermissions(PERMISSIONS.BILLING_READ)
  refunds(@WorkspaceId() ws: string) { return this.service.listRefunds(ws); }

  @Post('refunds')
  @RequirePermissions(PERMISSIONS.BILLING_MANAGE)
  createRefund(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Body() dto: CreateBillingRefundDto) { return this.service.createRefund(ws, dto, u.userId); }

  @Get('events')
  @RequirePermissions(PERMISSIONS.BILLING_READ)
  events(@WorkspaceId() ws: string) { return this.service.listEvents(ws); }

  @Get('marketplace-flows')
  @RequirePermissions(PERMISSIONS.BILLING_READ)
  marketplaceFlows(@WorkspaceId() ws: string) { return this.service.listMarketplaceFlows(ws); }

  @Post('marketplace-flows')
  @RequirePermissions(PERMISSIONS.BILLING_MANAGE)
  createMarketplaceFlow(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Body() dto: CreateMarketplaceFlowDto) { return this.service.createMarketplaceFlow(ws, dto as CreateMarketplaceFlowDto & Record<string, unknown>, u.userId); }
}
