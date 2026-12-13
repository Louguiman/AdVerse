import { Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AgentRegistryService } from './agent-registry.service';
import { AgentRegistryEnabledGuard } from '../../common/guards/agent-registry-enabled.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';

@UseGuards(AgentRegistryEnabledGuard, JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('agent-runs')
export class AgentRunsController {
  constructor(private readonly registry: AgentRegistryService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  list(@WorkspaceId() workspaceId: string, @Query('agentDefinitionId') agentDefinitionId?: string) {
    return this.registry.listWorkspaceRuns(workspaceId, agentDefinitionId);
  }

  @Get(':runId')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  get(@WorkspaceId() workspaceId: string, @Param('runId') runId: string) {
    return this.registry.getWorkspaceRun(workspaceId, runId);
  }

  @Post(':runId/cancel')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  cancel(@WorkspaceId() workspaceId: string, @Param('runId') runId: string, @CurrentUser() actor: AuthUser) {
    return this.registry.cancelWorkspaceRun(workspaceId, runId, actor.userId);
  }

  @Post(':runId/retry')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  retry(@WorkspaceId() workspaceId: string, @Param('runId') runId: string, @CurrentUser() actor: AuthUser) {
    return this.registry.retryWorkspaceRun(workspaceId, runId, actor.userId);
  }
}
