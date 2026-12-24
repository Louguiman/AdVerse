import { Body, Controller, Get, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { PaginationQueryDto } from '../../common/pagination/pagination.dto';
import { resolvePagination, setPaginationHeaders } from '../../common/pagination/pagination';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { KeywordService } from './keyword.service';
import { IntelligenceService } from '../intelligence/intelligence.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { CreateKeywordDto } from './dto/create-keyword.dto';
import { CreateKeywordMetricDto } from './dto/create-keyword-metric.dto';
import { ImportKeywordsDto } from './dto/import-keywords.dto';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('keywords')
export class KeywordController {
  constructor(private readonly keywords: KeywordService, private readonly intelligence: IntelligenceService) {}
  @Get()
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  async list(@WorkspaceId() ws: string, @Query() query: PaginationQueryDto, @Res({ passthrough: true }) res: Response) {
    const pagination = resolvePagination(query, {
      allowedSort: { createdAt: 'createdAt', term: 'term' },
      defaultSort: 'createdAt',
    });
    const [rows, total] = await this.keywords.list(ws, pagination);
    setPaginationHeaders(res, total, pagination);
    return rows;
  }
  @Post() @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE) create(@WorkspaceId() ws: string, @Body() dto: CreateKeywordDto) { return this.keywords.create(ws, dto); }
  @Post('import') @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE) import(@WorkspaceId() ws: string, @Body() dto: ImportKeywordsDto) { return this.keywords.import(ws, dto); }
  @Get(':id/metrics') @RequirePermissions(PERMISSIONS.WORKSPACE_READ) metrics(@WorkspaceId() ws: string, @Param('id') id: string) { return this.keywords.metrics(ws, id); }
  @Post(':id/metrics') @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE) addMetric(@WorkspaceId() ws: string, @Param('id') id: string, @Body() dto: CreateKeywordMetricDto) { return this.keywords.addMetric(ws, id, dto); }

  @Post(':id/enrich')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  enrich(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('id') id: string) { return this.intelligence.requestKeywordEnrichment(ws, id, user.userId); }
}
