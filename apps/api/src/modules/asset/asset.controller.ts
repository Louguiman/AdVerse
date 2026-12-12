import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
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
  list(@WorkspaceId() workspaceId: string) {
    return this.assets.list(workspaceId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  create(@WorkspaceId() workspaceId: string, @Body() dto: CreateAssetDto) {
    return this.assets.create(workspaceId, dto);
  }
}
