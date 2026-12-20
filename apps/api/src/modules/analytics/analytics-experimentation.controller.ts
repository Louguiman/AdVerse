import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AnalyticsExperimentationService } from './analytics-experimentation.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { CreateExperimentDto } from './dto/create-experiment.dto';
import { CreateExperimentEventDto } from './dto/create-experiment-event.dto';
import { ProposeRecommendationDto } from './dto/propose-recommendation.dto';
import { DecideRecommendationDto } from './dto/decide-recommendation.dto';
import { ExecuteRecommendationDto } from './dto/execute-recommendation.dto';
import { ListExperimentsQueryDto } from './dto/list-experiments-query.dto';
import { ListRecommendationsQueryDto } from './dto/list-recommendations-query.dto';
import { RecordRecommendationOutcomeDto } from './dto/record-recommendation-outcome.dto';
import { UpdateExperimentStatusDto } from './dto/update-experiment-status.dto';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('analytics')
export class AnalyticsExperimentationController {
  constructor(private readonly experimentation: AnalyticsExperimentationService) {}

  @Post('experiments')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  createExperiment(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateExperimentDto) {
    return this.experimentation.createExperiment(ws, dto, user.userId);
  }

  @Get('experiments')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  listExperiments(@WorkspaceId() ws: string, @Query() query: ListExperimentsQueryDto) {
    return this.experimentation.listExperiments(ws, query);
  }

  @Get('experiments/:experimentId')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  getExperiment(@WorkspaceId() ws: string, @Param('experimentId') experimentId: string) {
    return this.experimentation.getExperiment(ws, experimentId);
  }

  @Post('experiments/:experimentId/status')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  setExperimentStatus(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('experimentId') experimentId: string, @Body() dto: UpdateExperimentStatusDto) {
    return this.experimentation.setExperimentStatus(ws, experimentId, dto, user.userId);
  }

  @Post('experiments/:experimentId/events')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  recordExperimentEvent(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('experimentId') experimentId: string, @Body() dto: CreateExperimentEventDto) {
    return this.experimentation.recordExperimentEvent(ws, experimentId, dto, user.userId);
  }

  @Get('experiments/:experimentId/results')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  getExperimentResults(@WorkspaceId() ws: string, @Param('experimentId') experimentId: string) {
    return this.experimentation.getExperimentResults(ws, experimentId);
  }

  @Post('recommendations')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  proposeRecommendation(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: ProposeRecommendationDto) {
    return this.experimentation.proposeRecommendation(ws, dto, user.userId);
  }

  @Post('recommendations/from-insight/:insightId')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  proposeFromInsight(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('insightId') insightId: string) {
    return this.experimentation.proposeFromInsight(ws, insightId, user.userId);
  }

  @Get('recommendations')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  listRecommendations(@WorkspaceId() ws: string, @Query() query: ListRecommendationsQueryDto) {
    return this.experimentation.listRecommendations(ws, query);
  }

  @Post('recommendations/:recommendationId/decide')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  decideRecommendation(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('recommendationId') recommendationId: string, @Body() dto: DecideRecommendationDto) {
    return this.experimentation.decideRecommendation(ws, recommendationId, dto, user.userId);
  }

  @Post('recommendations/:recommendationId/execute')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  executeRecommendation(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('recommendationId') recommendationId: string, @Body() dto: ExecuteRecommendationDto) {
    return this.experimentation.executeRecommendation(ws, recommendationId, dto, user.userId);
  }

  @Post('recommendations/:recommendationId/outcome')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  recordRecommendationOutcome(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('recommendationId') recommendationId: string, @Body() dto: RecordRecommendationOutcomeDto) {
    return this.experimentation.recordRecommendationOutcome(ws, recommendationId, dto, user.userId);
  }
}
