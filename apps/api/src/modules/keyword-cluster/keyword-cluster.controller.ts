import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { KeywordClusterService } from './keyword-cluster.service';
import { CreateKeywordClusterDto } from './dto/create-keyword-cluster.dto';
import { AddClusterItemDto } from './dto/add-cluster-item.dto';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('keyword-clusters')
export class KeywordClusterController {
  constructor(private readonly clusters: KeywordClusterService) {}
  @Get() @RequirePermissions(PERMISSIONS.WORKSPACE_READ) list(@WorkspaceId() ws: string) { return this.clusters.list(ws); }
  @Post() @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE) create(@WorkspaceId() ws: string, @Body() dto: CreateKeywordClusterDto) { return this.clusters.create(ws, dto); }
  @Get(':id/items') @RequirePermissions(PERMISSIONS.WORKSPACE_READ) items(@WorkspaceId() ws: string, @Param('id') id: string) { return this.clusters.items(ws, id); }
  @Post(':id/items') @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE) addItem(@WorkspaceId() ws: string, @Param('id') id: string, @Body() dto: AddClusterItemDto) { return this.clusters.addItem(ws, id, dto.keywordId); }
  @Post(':id/recalculate') @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE) recalculate(@WorkspaceId() ws: string, @Param('id') id: string) { return this.clusters.recalculate(ws, id); }
}
