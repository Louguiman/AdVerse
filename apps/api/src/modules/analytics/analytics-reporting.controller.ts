import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AnalyticsReportingService } from './analytics-reporting.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { AnalyticsDashboardQueryDto } from './dto/analytics-dashboard-query.dto';
import { CreateAnalyticsExternalReportRunDto } from './dto/create-analytics-external-report-run.dto';
import { ListAnalyticsExternalReportRunsDto } from './dto/list-analytics-external-report-runs.dto';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('analytics')
export class AnalyticsReportingController {
  constructor(private readonly reporting: AnalyticsReportingService) {}

  @Get('feeds')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  listFeeds() { return this.reporting.listFeedDefinitions(); }

  @Get('dashboards/asset')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  assetDashboard(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Query() query: AnalyticsDashboardQueryDto) {
    return this.reporting.assetDashboard(ws, query, user.userId);
  }

  @Get('dashboards/portfolio')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  portfolioDashboard(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Query() query: AnalyticsDashboardQueryDto) {
    return this.reporting.portfolioDashboard(ws, query, user.userId);
  }

  @Get('report-snapshots/:requestKey')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  getSnapshot(@WorkspaceId() ws: string, @Param('requestKey') requestKey: string) {
    return this.reporting.getSnapshot(ws, requestKey);
  }

  @Get('external-report-runs')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  listExternalReportRuns(@WorkspaceId() ws: string, @Query() query: ListAnalyticsExternalReportRunsDto) {
    return this.reporting.listExternalReportRuns(ws, query);
  }

  @Post('external-report-runs')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  requestExternalReportRun(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAnalyticsExternalReportRunDto) {
    return this.reporting.requestExternalReportRun(ws, dto, user.userId);
  }
}
