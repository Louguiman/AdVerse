import { Body, Controller, Get, Param, ParseEnumPipe, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { resolvePagination, setPaginationHeaders } from '../../common/pagination/pagination';
import {
  AnalyticsEventStatus,
  AnalyticsIngestionJobStatus,
  AnalyticsMetricStatus,
  AnalyticsSourceStatus,
  AnalyticsStreamStatus,
} from '@adverse/database';
import { AnalyticsService } from './analytics.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { AnalyticsAggregateQueryDto } from './dto/analytics-aggregate-query.dto';
import { ListIngestionJobsDto } from './dto/list-ingestion-jobs.dto';
import { CollectAnalyticsEventsDto } from './dto/collect-analytics-events.dto';
import { CreateAnalyticsMetricDefinitionDto } from './dto/create-analytics-metric-definition.dto';
import { CreateAnalyticsSourceDto } from './dto/create-analytics-source.dto';
import { CreateAnalyticsConnectionDto } from './dto/create-analytics-connection.dto';
import { CreateAnalyticsStreamDto } from './dto/create-analytics-stream.dto';
import { CreateAnalyticsSchemaDto } from './dto/create-analytics-schema.dto';
import { CreateAnalyticsIngestionJobDto } from './dto/create-analytics-ingestion-job.dto';
import { IngestAnalyticsEventDto } from './dto/ingest-analytics-event.dto';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('metric-definitions')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  listMetricDefinitions(@WorkspaceId() ws: string, @Query('status', new ParseEnumPipe(AnalyticsMetricStatus, { optional: true })) status?: AnalyticsMetricStatus) {
    return this.analytics.listMetricDefinitions(ws, status);
  }

  @Post('metric-definitions')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  createMetricDefinition(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAnalyticsMetricDefinitionDto) {
    return this.analytics.createMetricDefinition(ws, dto, user.userId);
  }

  @Post('metric-definitions/:metricDefinitionId/activate')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  activateMetricDefinition(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('metricDefinitionId') metricDefinitionId: string) {
    return this.analytics.activateMetricDefinition(ws, metricDefinitionId, user.userId);
  }

  @Get('sources')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  listSources(@WorkspaceId() ws: string, @Query('status', new ParseEnumPipe(AnalyticsSourceStatus, { optional: true })) status?: AnalyticsSourceStatus) {
    return this.analytics.listSources(ws, status);
  }

  @Post('sources')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  createSource(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAnalyticsSourceDto) {
    return this.analytics.createSource(ws, dto, user.userId);
  }

  @Post('sources/:sourceId/status')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  setSourceStatus(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('sourceId') sourceId: string, @Body('status', new ParseEnumPipe(AnalyticsSourceStatus)) status: AnalyticsSourceStatus) {
    return this.analytics.setSourceStatus(ws, sourceId, status, user.userId);
  }

  @Get('connections')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  listConnections(@WorkspaceId() ws: string) { return this.analytics.listConnections(ws); }

  @Post('connections')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  createConnection(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAnalyticsConnectionDto) {
    return this.analytics.createConnection(ws, dto, user.userId);
  }

  @Get('streams')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  listStreams(@WorkspaceId() ws: string, @Query('status', new ParseEnumPipe(AnalyticsStreamStatus, { optional: true })) status?: AnalyticsStreamStatus) {
    return this.analytics.listStreams(ws, status);
  }

  @Post('streams')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  createStream(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAnalyticsStreamDto) {
    return this.analytics.createStream(ws, dto, user.userId);
  }

  @Post('streams/:streamId/status')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  setStreamStatus(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('streamId') streamId: string, @Body('status', new ParseEnumPipe(AnalyticsStreamStatus)) status: AnalyticsStreamStatus) {
    return this.analytics.setStreamStatus(ws, streamId, status, user.userId);
  }

  @Get('schemas')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  listSchemas(@WorkspaceId() ws: string, @Query('streamId') streamId?: string) { return this.analytics.listSchemas(ws, streamId); }

  @Post('schemas')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  createSchema(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAnalyticsSchemaDto) {
    return this.analytics.createSchema(ws, dto, user.userId);
  }

  @Post('schemas/:schemaId/activate')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  activateSchema(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('schemaId') schemaId: string) {
    return this.analytics.activateSchema(ws, schemaId, user.userId);
  }

  @Get('ingestion-jobs')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  async listIngestionJobs(@WorkspaceId() ws: string, @Query() dto: ListIngestionJobsDto, @Res({ passthrough: true }) res: Response) {
    const pagination = resolvePagination(dto, {
      allowedSort: { requestedAt: 'requestedAt', status: 'status' },
      defaultSort: 'requestedAt',
    });
    const [rows, total] = await this.analytics.listIngestionJobs(ws, dto.status, pagination);
    setPaginationHeaders(res, total, pagination);
    return rows;
  }

  @Get('ingestion-jobs/:jobId')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  getIngestionJob(@WorkspaceId() ws: string, @Param('jobId') jobId: string) { return this.analytics.getIngestionJob(ws, jobId); }

  @Post('ingestion-jobs')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  requestIngestionJob(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAnalyticsIngestionJobDto) {
    return this.analytics.requestIngestionJob(ws, dto, user.userId);
  }

  @Get('events')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  listEvents(
    @WorkspaceId() ws: string,
    @Query('status', new ParseEnumPipe(AnalyticsEventStatus, { optional: true })) status?: AnalyticsEventStatus,
    @Query('streamId') streamId?: string,
  ) {
    return this.analytics.listEvents(ws, status, streamId);
  }

  @Post('events')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  ingestEvent(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: IngestAnalyticsEventDto) {
    return this.analytics.ingestEvent(ws, dto, user.userId);
  }

  @Post('collector')
  @RequirePermissions(PERMISSIONS.ANALYTICS_MANAGE)
  collectEvents(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CollectAnalyticsEventsDto) {
    return this.analytics.collectEvents(ws, dto, user.userId);
  }

  @Get('aggregates')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  listAggregates(@WorkspaceId() ws: string, @Query() query: AnalyticsAggregateQueryDto) {
    return this.analytics.listAggregates(ws, query);
  }
}
