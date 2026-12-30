import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { SponsorshipService } from './sponsorship.service';
import { AdvertiserStatusDto, CampaignStatusDto, CreateAdvertiserDto, CreateCampaignDto, CreateCreativeDto, CreateDeliveryDto, CreateInvoiceDto, CreatePlacementDto, DeliveryStatusDto, InvoiceStatusDto, PlacementStatusDto, ReviewCreativeDto } from './dto/sponsorship.dto';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller()
export class SponsorshipController {
  constructor(private readonly service: SponsorshipService) {}

  @Get('sponsorship/advertisers')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  advertisers(@WorkspaceId() ws: string) { return this.service.listAdvertisers(ws); }

  @Post('sponsorship/advertisers')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createAdvertiser(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Body() dto: CreateAdvertiserDto) { return this.service.createAdvertiser(ws, dto, u.userId); }

  @Post('sponsorship/advertisers/:id/status')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  advertiserStatus(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: AdvertiserStatusDto) { return this.service.updateAdvertiserStatus(ws, id, dto, u.userId); }

  @Get('sponsorship/campaigns')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  campaigns(@WorkspaceId() ws: string, @Query('advertiserId') advertiserId?: string) { return this.service.listCampaigns(ws, advertiserId); }

  @Post('sponsorship/campaigns')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createCampaign(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Body() dto: CreateCampaignDto) { return this.service.createCampaign(ws, dto, u.userId); }

  @Post('sponsorship/campaigns/:id/status')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  campaignStatus(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: CampaignStatusDto) { return this.service.updateCampaignStatus(ws, id, dto, u.userId); }

  @Get('sponsorship/placements')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  placements(@WorkspaceId() ws: string, @Query('campaignId') campaignId?: string) { return this.service.listPlacements(ws, campaignId); }

  @Post('sponsorship/placements')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createPlacement(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Body() dto: CreatePlacementDto) { return this.service.createPlacement(ws, dto, u.userId); }

  @Post('sponsorship/placements/:id/status')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  placementStatus(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: PlacementStatusDto) { return this.service.updatePlacementStatus(ws, id, dto, u.userId); }

  @Get('sponsorship/creatives')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  creatives(@WorkspaceId() ws: string, @Query('campaignId') campaignId?: string) { return this.service.listCreatives(ws, campaignId); }

  @Post('sponsorship/creatives')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createCreative(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Body() dto: CreateCreativeDto) { return this.service.createCreative(ws, dto, u.userId); }

  @Post('sponsorship/creatives/:id/review')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  reviewCreative(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: ReviewCreativeDto) { return this.service.reviewCreative(ws, id, dto, u.userId); }

  @Get('sponsorship/deliveries')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  deliveries(@WorkspaceId() ws: string, @Query('placementId') placementId?: string) { return this.service.listDeliveries(ws, placementId); }

  @Post('sponsorship/deliveries')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createDelivery(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Body() dto: CreateDeliveryDto) { return this.service.createDelivery(ws, dto, u.userId); }

  @Post('sponsorship/deliveries/:id/status')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  deliveryStatus(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: DeliveryStatusDto) { return this.service.updateDeliveryStatus(ws, id, dto, u.userId); }

  @Get('sponsorship/invoices')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  invoices(@WorkspaceId() ws: string, @Query('campaignId') campaignId?: string) { return this.service.listInvoices(ws, campaignId); }

  @Post('sponsorship/invoices')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createInvoice(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Body() dto: CreateInvoiceDto) { return this.service.createInvoice(ws, dto, u.userId); }

  @Post('sponsorship/invoices/:id/status')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  invoiceStatus(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: InvoiceStatusDto) { return this.service.updateInvoiceStatus(ws, id, dto, u.userId); }
}
