import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { AgentOpsService } from './agent-ops.service';
import { AgentRegistryEnabledGuard } from '../../common/guards/agent-registry-enabled.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { UpdateAgentOpsPolicyDto } from './dto/update-agent-ops-policy.dto';

@UseGuards(AgentRegistryEnabledGuard, JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('agent-ops')
export class AgentOpsController {
  constructor(private readonly ops: AgentOpsService) {}

  @Get('policy')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  getPolicy(@WorkspaceId() workspaceId: string) {
    return this.ops.getPolicy(workspaceId);
  }

  @Put('policy')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  updatePolicy(@WorkspaceId() workspaceId: string, @CurrentUser() user: AuthUser, @Body() dto: UpdateAgentOpsPolicyDto) {
    return this.ops.upsertPolicy(workspaceId, dto, user.userId);
  }

  @Get('usage')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  usage(@WorkspaceId() workspaceId: string) {
    return this.ops.usage(workspaceId);
  }
}
