import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { AssetFactoryService } from './asset-factory.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { CreateAssetThemeDto } from './dto/create-asset-theme.dto';
import { CreateAssetPageDto } from './dto/create-asset-page.dto';
import { UpdateAssetFactoryConfigDto } from './dto/update-asset-config.dto';
import { PublishAssetDto } from './dto/publish-asset.dto';
import { RollbackAssetDto } from './dto/rollback-asset.dto';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller()
export class AssetFactoryController {
  constructor(private readonly factory: AssetFactoryService) {}

  @Get('asset-themes')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  listThemes(@WorkspaceId() ws: string) { return this.factory.listThemes(ws); }

  @Post('asset-themes')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  createTheme(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAssetThemeDto) { return this.factory.createTheme(ws, dto, user.userId); }

  @Get('assets/:assetId/factory')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  getConfig(@WorkspaceId() ws: string, @Param('assetId') assetId: string) { return this.factory.getConfig(ws, assetId); }

  @Post('assets/:assetId/config-versions')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  updateConfig(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assetId') assetId: string, @Body() dto: UpdateAssetFactoryConfigDto) { return this.factory.updateConfig(ws, assetId, dto, user.userId); }

  @Get('assets/:assetId/pages')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  listPages(@WorkspaceId() ws: string, @Param('assetId') assetId: string) { return this.factory.listPages(ws, assetId); }

  @Post('assets/:assetId/pages')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  createPage(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assetId') assetId: string, @Body() dto: CreateAssetPageDto) { return this.factory.createPage(ws, assetId, dto, user.userId); }

  @Post('assets/:assetId/publish')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  publish(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assetId') assetId: string, @Body() dto: PublishAssetDto) { return this.factory.publish(ws, assetId, dto, user.userId); }

  @Get('assets/:assetId/publications')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  publications(@WorkspaceId() ws: string, @Param('assetId') assetId: string) { return this.factory.publications(ws, assetId); }

  @Post('assets/:assetId/rollback')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  rollback(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assetId') assetId: string, @Body() dto: RollbackAssetDto) { return this.factory.rollback(ws, assetId, dto.publicationId, user.userId); }
}
