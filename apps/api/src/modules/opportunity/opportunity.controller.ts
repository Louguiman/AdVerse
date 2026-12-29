import { Body, Controller, Get, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { PaginationQueryDto } from '../../common/pagination/pagination.dto';
import { resolvePagination, setPaginationHeaders } from '../../common/pagination/pagination';
import { OpportunityService } from './opportunity.service';
import { IntelligenceService } from '../intelligence/intelligence.service';
import { CreateOpportunityDto } from './dto/create-opportunity.dto';
import { ScoreOpportunityDto } from './dto/score-opportunity.dto';
import { LaunchOpportunityDto } from './dto/launch-opportunity.dto';
import { CreateEvidenceDto } from './dto/create-evidence.dto';
import { ImportEvidenceDto } from './dto/import-evidence.dto';
import { CreateReviewDto } from './dto/create-review.dto';
import { CreateMarketEstimateDto } from './dto/create-market-estimate.dto';
import { CreateCompetitorObservationDto } from './dto/create-competitor-observation.dto';
import { TransitionOpportunityDto } from './dto/transition-opportunity.dto';
import { CreateLaunchProposalDto } from './dto/create-launch-proposal.dto';
import { EnrichOpportunityDto } from './dto/enrich-opportunity.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('opportunities')
export class OpportunityController {
  constructor(private readonly opportunities: OpportunityService, private readonly intelligence: IntelligenceService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  async list(@WorkspaceId() workspaceId: string, @Query() query: PaginationQueryDto, @Res({ passthrough: true }) res: Response) {
    const pagination = resolvePagination(query, {
      allowedSort: { createdAt: 'createdAt', updatedAt: 'updatedAt', title: 'title' },
      defaultSort: 'createdAt',
    });
    const [rows, total] = await this.opportunities.list(workspaceId, pagination);
    setPaginationHeaders(res, total, pagination);
    return rows;
  }

  @Post()
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  create(@WorkspaceId() workspaceId: string, @Body() dto: CreateOpportunityDto) {
    return this.opportunities.create(workspaceId, dto);
  }

  @Post(':id/score')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  score(@WorkspaceId() workspaceId: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ScoreOpportunityDto) {
    return this.opportunities.score(workspaceId, id, dto, user.userId);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  get(@WorkspaceId() workspaceId: string, @Param('id') id: string) {
    return this.opportunities.get(workspaceId, id);
  }

  @Get(':id/scores')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  scores(@WorkspaceId() workspaceId: string, @Param('id') id: string) {
    return this.opportunities.listScores(workspaceId, id);
  }

  @Get(':id/evidence')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  evidence(@WorkspaceId() workspaceId: string, @Param('id') id: string) {
    return this.opportunities.listEvidence(workspaceId, id);
  }

  @Post(':id/evidence')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  addEvidence(@WorkspaceId() workspaceId: string, @Param('id') id: string, @Body() dto: CreateEvidenceDto) {
    return this.opportunities.addEvidence(workspaceId, id, dto);
  }

  @Get(':id/evidence/export')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  exportEvidence(@WorkspaceId() workspaceId: string, @CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.opportunities.exportEvidence(workspaceId, id, user.userId);
  }

  @Post(':id/evidence/import')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  importEvidence(@WorkspaceId() workspaceId: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ImportEvidenceDto) {
    return this.opportunities.importEvidence(workspaceId, id, user.userId, dto);
  }

  @Get(':id/reviews')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  reviews(@WorkspaceId() workspaceId: string, @Param('id') id: string) {
    return this.opportunities.listReviews(workspaceId, id);
  }

  @Post(':id/reviews')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  review(
    @WorkspaceId() workspaceId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateReviewDto,
  ) {
    return this.opportunities.addReview(workspaceId, id, dto, user.userId);
  }

  @Get(':id/estimates')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  estimates(@WorkspaceId() ws: string, @Param('id') id: string) { return this.opportunities.listEstimates(ws, id); }

  @Post(':id/estimates')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  addEstimate(@WorkspaceId() ws: string, @Param('id') id: string, @Body() dto: CreateMarketEstimateDto) { return this.opportunities.addEstimate(ws, id, dto); }

  @Get(':id/competitors')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  competitors(@WorkspaceId() ws: string, @Param('id') id: string) { return this.opportunities.listCompetitors(ws, id); }

  @Post(':id/competitors')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  addCompetitor(@WorkspaceId() ws: string, @Param('id') id: string, @Body() dto: CreateCompetitorObservationDto) { return this.opportunities.addCompetitor(ws, id, dto); }

  @Post(':id/analyze-competitors')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  analyzeCompetitors(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('id') id: string) { return this.intelligence.requestCompetitorAnalysis(ws, id, user.userId); }

  @Post(':id/estimate-market')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  estimateMarket(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('id') id: string) { return this.intelligence.requestMarketEstimation(ws, id, user.userId); }

  @Post(':id/enrich')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  enrich(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: EnrichOpportunityDto) {
    return this.intelligence.requestOpportunityEnrichment(ws, id, dto, user.userId);
  }

  @Post(':id/transition')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  transition(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: TransitionOpportunityDto) { return this.opportunities.transition(ws, id, dto.status, user.userId); }

  @Post(':id/launch-proposal')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  launchProposal(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CreateLaunchProposalDto) { return this.opportunities.createLaunchProposal(ws, id, dto, user.userId); }

  @Get(':id/launch-proposals')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  launchProposals(@WorkspaceId() ws: string, @Param('id') id: string) { return this.opportunities.listLaunchProposals(ws, id); }

  @Post(':id/launch-proposals/:proposalId/approve')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  approveLaunchProposal(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Param('proposalId') proposalId: string) {
    return this.opportunities.reviewLaunchProposal(ws, id, proposalId, 'approved', user.userId);
  }

  @Post(':id/launch-proposals/:proposalId/reject')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  rejectLaunchProposal(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Param('proposalId') proposalId: string) {
    return this.opportunities.reviewLaunchProposal(ws, id, proposalId, 'rejected', user.userId);
  }

  @Post(':id/launch')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE, PERMISSIONS.ASSETS_MANAGE)
  launch(
    @WorkspaceId() workspaceId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: LaunchOpportunityDto,
  ) {
    return this.opportunities.launch(workspaceId, id, dto, user.userId);
  }
}
