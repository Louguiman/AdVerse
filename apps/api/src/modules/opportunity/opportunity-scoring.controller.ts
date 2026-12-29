import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { OpportunityScoringService } from './opportunity-scoring.service';
import { CreateScoringConfigDto } from './dto/create-scoring-config.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('opportunity-scoring-configs')
export class OpportunityScoringConfigController {
  constructor(private readonly scoring: OpportunityScoringService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  list(@WorkspaceId() workspaceId: string, @Query('key') key?: string) {
    return this.scoring.list(workspaceId, key);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  create(@WorkspaceId() workspaceId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateScoringConfigDto) {
    return this.scoring.create(workspaceId, dto, user.userId);
  }

  @Post(':id/activate')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  activate(@WorkspaceId() workspaceId: string, @CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.scoring.activate(workspaceId, id, user.userId);
  }
}
