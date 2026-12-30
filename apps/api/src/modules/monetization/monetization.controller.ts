import { Body, Controller, Get, Headers, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { MonetizationService } from './monetization.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { CreateAssessmentDto } from './dto/create-assessment.dto';
import { ReviewAssessmentDto } from './dto/review-assessment.dto';
import { IngestMonetizationEventDto } from './dto/ingest-monetization-event.dto';
import { IngestMonetizationWebhookDto } from './dto/ingest-monetization-webhook.dto';
import { CreateMonetizationPlacementDto } from './dto/create-monetization-placement.dto';
import { UpdateMonetizationPlacementDto } from './dto/update-monetization-placement.dto';
import { CreateChannelConfigurationDto } from './dto/create-channel-configuration.dto';
import { CreateMonetizationChannelDto } from './dto/create-monetization-channel.dto';
import { CreateMonetizationProfileDto } from './dto/create-monetization-profile.dto';
import { CreateMonetizationProviderDto } from './dto/create-monetization-provider.dto';
import { CreateMonetizationScoringConfigDto } from './dto/create-monetization-scoring-config.dto';
import { CreateProviderAccountDto } from './dto/create-provider-account.dto';
import { UpdateChannelStatusDto } from './dto/update-channel-status.dto';
import { RequestMonetizationSyncDto } from './dto/request-monetization-sync.dto';
import { RecordMonetizationPolicyDecisionDto } from './dto/record-monetization-policy-decision.dto';
import { ListMonetizationAttributionsDto } from './dto/list-monetization-attributions.dto';
import { ReconciliationWindowDto } from './dto/reconciliation-window.dto';
import { EvaluateAdPlacementDto } from './dto/evaluate-ad-placement.dto';
import { CreateAffiliateProgramDto } from './dto/create-affiliate-program.dto';
import { CreateAffiliateAccountDto } from './dto/create-affiliate-account.dto';
import { CreateAffiliateCampaignDto } from './dto/create-affiliate-campaign.dto';
import { CreateAffiliateLinkDto } from './dto/create-affiliate-link.dto';
import { IngestAffiliateConversionDto } from './dto/ingest-affiliate-conversion.dto';
import { IngestAffiliatePayoutDto } from './dto/ingest-affiliate-payout.dto';
import { IngestAffiliateWebhookDto } from './dto/ingest-affiliate-webhook.dto';
import { UpdateAffiliateSettlementDto } from './dto/update-affiliate-settlement.dto';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('monetization')
export class MonetizationController {
  constructor(private readonly monetization: MonetizationService) {}

  @Get('profiles')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  listProfiles(@WorkspaceId() ws: string, @Query('assetId') assetId?: string) { return this.monetization.listProfiles(ws, assetId); }

  @Post('profiles')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createProfile(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateMonetizationProfileDto) { return this.monetization.createProfile(ws, dto, user.userId); }

  @Get('channels')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  listChannels(@WorkspaceId() ws: string, @Query('assetId') assetId?: string) { return this.monetization.listChannels(ws, assetId); }

  @Post('channels')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createChannel(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateMonetizationChannelDto) { return this.monetization.createChannel(ws, dto, user.userId); }

  @Get('channels/:channelId/configurations')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  listChannelConfigurations(@WorkspaceId() ws: string, @Param('channelId') channelId: string) { return this.monetization.listChannelConfigurations(ws, channelId); }

  @Post('channels/:channelId/configurations')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createChannelConfiguration(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('channelId') channelId: string, @Body() dto: CreateChannelConfigurationDto) { return this.monetization.createChannelConfiguration(ws, channelId, dto, user.userId); }

  @Post('channels/:channelId/status')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  updateChannelStatus(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('channelId') channelId: string, @Body() dto: UpdateChannelStatusDto) { return this.monetization.updateChannelStatus(ws, channelId, dto, user.userId); }

  @Get('providers')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  listProviders(@WorkspaceId() ws: string) { return this.monetization.listProviders(ws); }

  @Post('providers')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createProvider(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateMonetizationProviderDto) { return this.monetization.createProvider(ws, dto, user.userId); }

  @Get('scoring-configs')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  listScoringConfigs(@WorkspaceId() ws: string, @Query('key') key?: string) { return this.monetization.listScoringConfigs(ws, key); }

  @Post('scoring-configs')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createScoringConfig(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateMonetizationScoringConfigDto) { return this.monetization.createScoringConfig(ws, dto, user.userId); }

  @Post('scoring-configs/:id/activate')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  activateScoringConfig(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('id') id: string) { return this.monetization.activateScoringConfig(ws, id, user.userId); }

  @Get('provider-accounts')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  listProviderAccounts(@WorkspaceId() ws: string) { return this.monetization.listProviderAccounts(ws); }

  @Post('provider-accounts')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createProviderAccount(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateProviderAccountDto) { return this.monetization.createProviderAccount(ws, dto, user.userId); }

  @Get('sync-runs')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  listProviderSyncRuns(@WorkspaceId() ws: string, @Query('providerAccountId') providerAccountId?: string) { return this.monetization.listProviderSyncRuns(ws, providerAccountId); }

  @Post('provider-accounts/:providerAccountId/sync')
  @HttpCode(202)
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  requestProviderSync(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('providerAccountId') providerAccountId: string, @Body() dto: RequestMonetizationSyncDto) { return this.monetization.requestProviderSync(ws, providerAccountId, dto, user.userId); }

  @Get('assessments')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  listAssessments(@WorkspaceId() ws: string, @Query('assetId') assetId?: string) { return this.monetization.listAssessments(ws, assetId); }

  @Post('assessments')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createAssessment(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAssessmentDto) { return this.monetization.createAssessment(ws, dto, user.userId); }

  @Post('assessments/:assessmentId/review')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  reviewAssessment(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assessmentId') assessmentId: string, @Body() dto: ReviewAssessmentDto) { return this.monetization.reviewAssessment(ws, assessmentId, dto, user.userId); }

  @Get('events')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  listEvents(@WorkspaceId() ws: string, @Query('assetId') assetId?: string) { return this.monetization.listEvents(ws, assetId); }

  @Post('events/ingest')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  ingestEvent(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: IngestMonetizationEventDto) { return this.monetization.ingestEvent(ws, dto, user.userId); }

  @Post('webhooks/:providerKey')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  ingestWebhook(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('providerKey') providerKey: string, @Body() dto: IngestMonetizationWebhookDto, @Headers('x-adverse-signature') signature?: string) {
    return this.monetization.ingestWebhook(ws, providerKey, dto, signature, user.userId);
  }

  @Post('events/:eventId/reprocess')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  reprocessEvent(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('eventId') eventId: string) {
    return this.monetization.reprocessEvent(ws, eventId, user.userId);
  }

  @Post('events/:eventId/attribute')
  @HttpCode(202)
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  requestAttribution(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('eventId') eventId: string) {
    return this.monetization.requestAttribution(ws, eventId, user.userId);
  }

  @Get('attributions')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  listAttributions(@WorkspaceId() ws: string, @Query() dto: ListMonetizationAttributionsDto) {
    return this.monetization.listAttributions(ws, dto);
  }

  @Post('attributions/:attributionId/post')
  @HttpCode(202)
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  requestPosting(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('attributionId') attributionId: string) {
    return this.monetization.requestPosting(ws, attributionId, user.userId);
  }

  @Get('reconciliation')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  reconciliationReport(@WorkspaceId() ws: string, @Query() dto: ReconciliationWindowDto) {
    return this.monetization.reconciliationReport(ws, dto);
  }

  @Post('reconciliation/requests')
  @HttpCode(202)
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  requestReconciliation(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: ReconciliationWindowDto) {
    return this.monetization.requestReconciliation(ws, dto, user.userId);
  }

  @Get('placements')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  listPlacements(@WorkspaceId() ws: string, @Query('assetId') assetId?: string) { return this.monetization.listPlacements(ws, assetId); }

  @Post('placements')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createPlacement(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateMonetizationPlacementDto) { return this.monetization.createPlacement(ws, dto, user.userId); }

  @Patch('placements/:placementId')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  updatePlacement(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('placementId') placementId: string, @Body() dto: UpdateMonetizationPlacementDto) { return this.monetization.updatePlacement(ws, placementId, dto, user.userId); }

  @Post('placements/:placementId/eligibility')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  evaluateAdsEligibility(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('placementId') placementId: string, @Body() dto: EvaluateAdPlacementDto) { return this.monetization.evaluateAdsEligibility(ws, placementId, dto, user.userId); }

  @Get('affiliate/programs')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  listAffiliatePrograms(@WorkspaceId() ws: string) { return this.monetization.listAffiliatePrograms(ws); }

  @Post('affiliate/programs')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createAffiliateProgram(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAffiliateProgramDto) { return this.monetization.createAffiliateProgram(ws, dto, user.userId); }

  @Get('affiliate/accounts')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  listAffiliateAccounts(@WorkspaceId() ws: string, @Query('programId') programId?: string) { return this.monetization.listAffiliateAccounts(ws, programId); }

  @Post('affiliate/accounts')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createAffiliateAccount(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAffiliateAccountDto) { return this.monetization.createAffiliateAccount(ws, dto, user.userId); }

  @Get('affiliate/campaigns')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  listAffiliateCampaigns(@WorkspaceId() ws: string, @Query('programId') programId?: string) { return this.monetization.listAffiliateCampaigns(ws, programId); }

  @Post('affiliate/campaigns')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createAffiliateCampaign(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAffiliateCampaignDto) { return this.monetization.createAffiliateCampaign(ws, dto, user.userId); }

  @Get('affiliate/links')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  listAffiliateLinks(@WorkspaceId() ws: string, @Query('assetId') assetId?: string, @Query('campaignId') campaignId?: string) { return this.monetization.listAffiliateLinks(ws, assetId, campaignId); }

  @Post('affiliate/links')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createAffiliateLink(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAffiliateLinkDto) { return this.monetization.createAffiliateLink(ws, dto, user.userId); }

  @Post('affiliate/conversions')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  ingestAffiliateConversion(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: IngestAffiliateConversionDto) { return this.monetization.ingestAffiliateConversion(ws, dto, user.userId); }

  @Get('affiliate/conversions')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  listAffiliateConversions(@WorkspaceId() ws: string, @Query('linkId') linkId?: string) { return this.monetization.listAffiliateConversions(ws, linkId); }

  @Get('affiliate/commissions')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  listAffiliateCommissions(@WorkspaceId() ws: string) { return this.monetization.listAffiliateCommissions(ws); }

  @Patch('affiliate/commissions/:commissionId/status')
  @HttpCode(202)
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  requestAffiliateCommissionStatus(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('commissionId') commissionId: string, @Body() dto: UpdateAffiliateSettlementDto) { return this.monetization.requestAffiliateCommissionStatus(ws, commissionId, dto, user.userId); }

  @Post('affiliate/payouts')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  ingestAffiliatePayout(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: IngestAffiliatePayoutDto) { return this.monetization.ingestAffiliatePayout(ws, dto, user.userId); }

  @Get('affiliate/payouts')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  listAffiliatePayouts(@WorkspaceId() ws: string, @Query('accountId') accountId?: string) { return this.monetization.listAffiliatePayouts(ws, accountId); }

  @Post('affiliate/webhooks/:providerKey')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  ingestAffiliateWebhook(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('providerKey') providerKey: string, @Body() dto: IngestAffiliateWebhookDto, @Headers('x-adverse-signature') signature?: string) {
    return this.monetization.ingestAffiliateWebhook(ws, providerKey, dto, signature, user.userId);
  }

  @Get('policy-decisions')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  listPolicyDecisions(@WorkspaceId() ws: string, @Query('subjectType') subjectType?: string, @Query('subjectId') subjectId?: string) { return this.monetization.listPolicyDecisions(ws, subjectType, subjectId); }

  @Post('policy-decisions')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  recordPolicyDecision(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: RecordMonetizationPolicyDecisionDto) { return this.monetization.recordPolicyDecision(ws, dto, user.userId); }
}
