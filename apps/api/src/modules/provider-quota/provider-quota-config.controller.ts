import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ProviderQuotaConfigService } from './provider-quota-config.service';
import { CreateProviderQuotaConfigDto } from './dto/create-provider-quota-config.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('provider-quota-configs')
export class ProviderQuotaConfigController {
  constructor(private readonly quotaConfigs: ProviderQuotaConfigService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  list(@WorkspaceId() workspaceId: string, @Query('providerId') providerId?: string) {
    return this.quotaConfigs.list(workspaceId, providerId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  create(@WorkspaceId() workspaceId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateProviderQuotaConfigDto) {
    return this.quotaConfigs.create(workspaceId, dto, user.userId);
  }

  @Post(':id/activate')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  activate(@WorkspaceId() workspaceId: string, @CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.quotaConfigs.activate(workspaceId, id, user.userId);
  }
}
