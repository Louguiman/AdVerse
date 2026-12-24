import { Body, Controller, Get, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { PaginationQueryDto } from '../../common/pagination/pagination.dto';
import { resolvePagination, setPaginationHeaders } from '../../common/pagination/pagination';
import { AssetService } from './asset.service';
import { CreateAssetDto } from './dto/create-asset.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('assets')
export class AssetController {
  constructor(private readonly assets: AssetService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  async list(@WorkspaceId() workspaceId: string, @Query() query: PaginationQueryDto, @Res({ passthrough: true }) res: Response) {
    const pagination = resolvePagination(query, {
      allowedSort: { createdAt: 'createdAt', updatedAt: 'updatedAt', name: 'name' },
      defaultSort: 'createdAt',
    });
    const [rows, total] = await this.assets.list(workspaceId, pagination);
    setPaginationHeaders(res, total, pagination);
    return rows;
  }

  @Post()
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  create(@WorkspaceId() workspaceId: string, @Body() dto: CreateAssetDto) {
    return this.assets.create(workspaceId, dto);
  }
}
