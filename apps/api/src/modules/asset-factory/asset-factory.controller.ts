import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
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
import { CreateAssetTemplateDto } from './dto/create-asset-template.dto';
import { SetTemplateCapabilitiesDto } from './dto/set-template-capabilities.dto';
import { ApplyAssetTemplateDto } from './dto/apply-asset-template.dto';
import { CreateAssetContentItemDto } from './dto/create-asset-content-item.dto';
import {
  CreateAssetSeoRecordDto,
  RecordAssetQualityCheckDto,
  RegisterAssetMediaDto,
  UpdateDeploymentHealthDto,
} from './dto/asset-factory-extended.dto';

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

  @Get('asset-templates')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  listTemplates(@WorkspaceId() ws: string, @Query('assetType') assetType?: string) { return this.factory.listTemplates(ws, assetType); }

  @Post('asset-templates')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  createTemplate(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAssetTemplateDto) { return this.factory.createTemplate(ws, dto, user.userId); }

  @Get('asset-templates/:templateId/capabilities')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  listCapabilities(@WorkspaceId() ws: string, @Param('templateId') templateId: string) { return this.factory.listCapabilities(ws, templateId); }

  @Post('asset-templates/:templateId/capabilities')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  setCapabilities(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('templateId') templateId: string, @Body() dto: SetTemplateCapabilitiesDto) { return this.factory.setCapabilities(ws, templateId, dto, user.userId); }

  @Post('assets/:assetId/template')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  applyTemplate(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assetId') assetId: string, @Body() dto: ApplyAssetTemplateDto) { return this.factory.applyTemplate(ws, assetId, dto, user.userId); }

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

  @Get('assets/:assetId/content-items')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  listContentItems(@WorkspaceId() ws: string, @Param('assetId') assetId: string) { return this.factory.listContentItems(ws, assetId); }

  @Post('assets/:assetId/content-items')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  createContentItem(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assetId') assetId: string, @Body() dto: CreateAssetContentItemDto) { return this.factory.createContentItem(ws, assetId, dto, user.userId); }

  @Get('assets/:assetId/media')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  listMedia(@WorkspaceId() ws: string, @Param('assetId') assetId: string) { return this.factory.listMedia(ws, assetId); }

  @Post('assets/:assetId/media')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  registerMedia(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assetId') assetId: string, @Body() dto: RegisterAssetMediaDto) { return this.factory.registerMedia(ws, assetId, dto, user.userId); }

  @Post('assets/:assetId/media/:mediaId/ready')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  markMediaReady(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assetId') assetId: string, @Param('mediaId') mediaId: string) { return this.factory.markMediaReady(ws, assetId, mediaId, user.userId); }

  @Get('assets/:assetId/seo')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  listSeoRecords(@WorkspaceId() ws: string, @Param('assetId') assetId: string) { return this.factory.listSeoRecords(ws, assetId); }

  @Post('assets/:assetId/seo')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  createSeoRecord(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assetId') assetId: string, @Body() dto: CreateAssetSeoRecordDto) { return this.factory.createSeoRecord(ws, assetId, dto, user.userId); }

  @Get('assets/:assetId/quality-checks')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  listQualityChecks(@WorkspaceId() ws: string, @Param('assetId') assetId: string) { return this.factory.listQualityChecks(ws, assetId); }

  @Post('assets/:assetId/quality-checks')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  recordQualityCheck(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assetId') assetId: string, @Body() dto: RecordAssetQualityCheckDto) { return this.factory.recordQualityCheck(ws, assetId, dto, user.userId); }

  @Post('assets/:assetId/quality-checks/run')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  runQualityChecks(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assetId') assetId: string) { return this.factory.runQualityChecks(ws, assetId, user.userId); }

  @Post('assets/:assetId/ready')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  markReady(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assetId') assetId: string) { return this.factory.markReady(ws, assetId, user.userId); }

  @Post('assets/:assetId/publish')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  publish(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assetId') assetId: string, @Body() dto: PublishAssetDto) { return this.factory.publish(ws, assetId, dto, user.userId); }

  @Post('assets/:assetId/pause')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  pause(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assetId') assetId: string) { return this.factory.pause(ws, assetId, user.userId); }

  @Post('assets/:assetId/resume')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  resume(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assetId') assetId: string) { return this.factory.resume(ws, assetId, user.userId); }

  @Post('assets/:assetId/archive')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  archive(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assetId') assetId: string) { return this.factory.archive(ws, assetId, user.userId); }

  @Get('assets/:assetId/publications')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  publications(@WorkspaceId() ws: string, @Param('assetId') assetId: string) { return this.factory.publications(ws, assetId); }

  @Get('assets/:assetId/builds')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  builds(@WorkspaceId() ws: string, @Param('assetId') assetId: string) { return this.factory.builds(ws, assetId); }

  @Get('assets/:assetId/deployments')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  deployments(@WorkspaceId() ws: string, @Param('assetId') assetId: string) { return this.factory.deployments(ws, assetId); }

  @Post('assets/:assetId/deployments/:deploymentId/health')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  updateDeploymentHealth(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assetId') assetId: string, @Param('deploymentId') deploymentId: string, @Body() dto: UpdateDeploymentHealthDto) { return this.factory.updateDeploymentHealth(ws, assetId, deploymentId, dto, user.userId); }

  @Post('assets/:assetId/rollback')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  rollback(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('assetId') assetId: string, @Body() dto: RollbackAssetDto) { return this.factory.rollback(ws, assetId, dto.publicationId, user.userId); }
}
