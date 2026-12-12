import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { DomainService } from './domain.service';
import { CreateDomainDto } from './dto/create-domain.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller()
export class DomainController {
  constructor(private readonly domains: DomainService) {}

  @Get('assets/:assetId/domains')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  list(@WorkspaceId() workspaceId: string, @Param('assetId') assetId: string) {
    return this.domains.list(workspaceId, assetId);
  }

  @Post('assets/:assetId/domains')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  create(@WorkspaceId() workspaceId: string, @Param('assetId') assetId: string, @Body() dto: CreateDomainDto) {
    return this.domains.create(workspaceId, assetId, dto);
  }

  @Post('domains/:domainId/verify')
  @RequirePermissions(PERMISSIONS.ASSETS_MANAGE)
  verify(@WorkspaceId() workspaceId: string, @CurrentUser() user: AuthUser, @Param('domainId') domainId: string) {
    return this.domains.verify(workspaceId, domainId, user.userId);
  }
}
