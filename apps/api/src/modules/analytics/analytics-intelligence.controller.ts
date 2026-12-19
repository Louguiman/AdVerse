import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AnalyticsIntelligenceService } from './analytics-intelligence.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { CreateInvestigationDto } from './dto/create-investigation.dto';
import { DetectInsightsDto } from './dto/detect-insights.dto';
import { GenerateForecastsDto } from './dto/generate-forecasts.dto';
import { ListForecastsQueryDto } from './dto/list-forecasts-query.dto';
import { ListInsightsQueryDto } from './dto/list-insights-query.dto';
import { RecordForecastOutcomeDto } from './dto/record-forecast-outcome.dto';
import { RefreshAssetScoreDto } from './dto/refresh-asset-score.dto';
import { UpdateInsightStatusDto } from './dto/update-insight-status.dto';
import { UpdateInvestigationDto } from './dto/update-investigation.dto';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('analytics')
export class AnalyticsIntelligenceController {
  constructor(private readonly intelligence: AnalyticsIntelligenceService) {}

  @Post('asset-performance/:assetId/score')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  refreshAssetScore(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assetId') assetId: string, @Body() dto: RefreshAssetScoreDto) {
    return this.intelligence.refreshAssetScore(ws, assetId, dto, user.userId);
  }

  @Get('asset-performance/:assetId/scores')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  listAssetScores(@WorkspaceId() ws: string, @Param('assetId') assetId: string) {
    return this.intelligence.listAssetScores(ws, assetId);
  }

  @Get('asset-performance/:assetId')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  latestAssetScore(@WorkspaceId() ws: string, @Param('assetId') assetId: string) {
    return this.intelligence.latestAssetScore(ws, assetId);
  }

  @Post('insights/detect')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  detectInsights(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: DetectInsightsDto) {
    return this.intelligence.detectInsights(ws, dto, user.userId);
  }

  @Get('insights')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  listInsights(@WorkspaceId() ws: string, @Query() query: ListInsightsQueryDto) {
    return this.intelligence.listInsights(ws, query);
  }

  @Post('insights/:insightId/status')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  updateInsightStatus(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('insightId') insightId: string, @Body() dto: UpdateInsightStatusDto) {
    return this.intelligence.updateInsightStatus(ws, insightId, dto, user.userId);
  }

  @Post('insights/:insightId/investigations')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  createInvestigation(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('insightId') insightId: string, @Body() dto: CreateInvestigationDto) {
    return this.intelligence.createInvestigation(ws, insightId, dto, user.userId);
  }

  @Post('investigations/:investigationId')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  updateInvestigation(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('investigationId') investigationId: string, @Body() dto: UpdateInvestigationDto) {
    return this.intelligence.updateInvestigation(ws, investigationId, dto, user.userId);
  }

  @Post('forecasts/generate')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  generateForecasts(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: GenerateForecastsDto) {
    return this.intelligence.generateForecasts(ws, dto, user.userId);
  }

  @Get('forecasts')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  listForecasts(@WorkspaceId() ws: string, @Query() query: ListForecastsQueryDto) {
    return this.intelligence.listForecasts(ws, query);
  }

  @Post('forecasts/:forecastId/outcome')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  recordForecastOutcome(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('forecastId') forecastId: string, @Body() dto: RecordForecastOutcomeDto) {
    return this.intelligence.recordForecastOutcome(ws, forecastId, dto, user.userId);
  }
}
