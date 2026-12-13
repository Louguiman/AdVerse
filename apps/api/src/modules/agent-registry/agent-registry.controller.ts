import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, UseGuards } from '@nestjs/common';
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
import { CreateAgentDefinitionDto } from './dto/create-agent-definition.dto';
import { CreateAgentVersionDto } from './dto/create-agent-version.dto';
import { CreateAgentEvaluationDto } from './dto/create-agent-evaluation.dto';
import { UpdateAgentEvaluationResultDto } from './dto/update-agent-evaluation-result.dto';
import { RunAgentEvaluationDto } from './dto/run-agent-evaluation.dto';
import { CreateAgentRunDto } from './dto/create-agent-run.dto';
import { ExecuteAgentToolDto } from './dto/execute-agent-tool.dto';
import { CreateAgentApprovalDto } from './dto/create-agent-approval.dto';
import { DecideAgentApprovalDto } from './dto/decide-agent-approval.dto';
import { CreateAgentToolDto } from './dto/create-agent-tool.dto';
import { CreateAgentModelPolicyDto } from './dto/create-agent-model-policy.dto';
import { CreateAgentPromptDto } from './dto/create-agent-prompt.dto';

@UseGuards(AgentRegistryEnabledGuard, JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('agents')
export class AgentRegistryController {
  constructor(private readonly registry: AgentRegistryService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  listDefinitions(@WorkspaceId() workspaceId: string) {
    return this.registry.listDefinitions(workspaceId);
  }

  @Get('tools')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  listTools(@WorkspaceId() workspaceId: string) {
    return this.registry.listTools(workspaceId);
  }

  @Get('tool-calls')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  listToolCalls(@WorkspaceId() workspaceId: string, @Query('toolKey') toolKey?: string, @Query('runId') runId?: string) {
    return this.registry.listToolCalls(workspaceId, toolKey, runId);
  }

  @Get('approvals')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  listApprovals(@WorkspaceId() workspaceId: string, @Query('status') status?: string) {
    return this.registry.listApprovals(workspaceId, status);
  }

  @Post('approvals-expire-sweep')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  expireApprovals(@WorkspaceId() workspaceId: string, @CurrentUser() user: AuthUser) {
    return this.registry.expirePendingApprovals(workspaceId, user.userId);
  }

  @Get('approvals/:approvalId')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  getApproval(@WorkspaceId() workspaceId: string, @Param('approvalId') approvalId: string) {
    return this.registry.getApproval(workspaceId, approvalId);
  }

  @Post('approvals/:approvalId/cancel')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  cancelApproval(@WorkspaceId() workspaceId: string, @Param('approvalId') approvalId: string, @CurrentUser() user: AuthUser, @Body() dto: DecideAgentApprovalDto) {
    return this.registry.cancelApproval(workspaceId, approvalId, user.userId, dto.reason);
  }

  @Post('approvals')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  createApproval(@WorkspaceId() workspaceId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAgentApprovalDto) {
    return this.registry.createApproval(workspaceId, dto as any, user.userId);
  }

  @Post('approvals/:approvalId/approve')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  approve(@WorkspaceId() workspaceId: string, @Param('approvalId') approvalId: string, @CurrentUser() user: AuthUser, @Body() dto: DecideAgentApprovalDto) {
    return this.registry.decideApproval(workspaceId, approvalId, 'approved', dto, user.userId);
  }

  @Post('approvals/:approvalId/reject')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  reject(@WorkspaceId() workspaceId: string, @Param('approvalId') approvalId: string, @CurrentUser() user: AuthUser, @Body() dto: DecideAgentApprovalDto) {
    return this.registry.decideApproval(workspaceId, approvalId, 'rejected', dto, user.userId);
  }

  @Post('approvals/:approvalId/execute')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  executeApproved(@WorkspaceId() workspaceId: string, @Param('approvalId') approvalId: string, @CurrentUser() user: AuthUser) {
    return this.registry.executeApprovedTool(workspaceId, approvalId, user.userId);
  }

  @Post('tools')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  createTool(@WorkspaceId() workspaceId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAgentToolDto) {
    return this.registry.createTool(workspaceId, dto, user.userId);
  }
  @Post('tools/:toolKey/execute')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  executeTool(@WorkspaceId() workspaceId: string, @Param('toolKey') toolKey: string, @CurrentUser() user: AuthUser, @Body() dto: ExecuteAgentToolDto) {
    return this.registry.executeTool(workspaceId, toolKey, dto, user.userId);
  }

  @Get('model-policies')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  listModelPolicies(@WorkspaceId() workspaceId: string) {
    return this.registry.listModelPolicies(workspaceId);
  }

  @Post('model-policies')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  createModelPolicy(@WorkspaceId() workspaceId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAgentModelPolicyDto) {
    return this.registry.createModelPolicy(workspaceId, dto, user.userId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  createDefinition(@WorkspaceId() workspaceId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAgentDefinitionDto) {
    return this.registry.createDefinition(workspaceId, dto, user.userId);
  }

  @Get(':agentId')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  getDefinition(@WorkspaceId() workspaceId: string, @Param('agentId') agentId: string) {
    return this.registry.getDefinition(workspaceId, agentId);
  }

  @Post(':agentId/archive')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  archiveDefinition(@WorkspaceId() workspaceId: string, @Param('agentId') agentId: string, @CurrentUser() user: AuthUser) {
    return this.registry.setDefinitionStatus(workspaceId, agentId, 'archived' as any, user.userId);
  }

  @Get(':agentId/versions')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  listVersions(@WorkspaceId() workspaceId: string, @Param('agentId') agentId: string) {
    return this.registry.listVersions(workspaceId, agentId);
  }

  @Post(':agentId/versions')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  createVersion(@WorkspaceId() workspaceId: string, @Param('agentId') agentId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAgentVersionDto) {
    return this.registry.createVersion(workspaceId, agentId, dto, user.userId);
  }

  @Post(':agentId/versions/:versionId/validate')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  validateVersion(@WorkspaceId() workspaceId: string, @Param('agentId') agentId: string, @Param('versionId') versionId: string, @CurrentUser() user: AuthUser) {
    return this.registry.validateVersion(workspaceId, agentId, versionId, user.userId);
  }

  @Post(':agentId/versions/:versionId/activate')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  activateVersion(@WorkspaceId() workspaceId: string, @Param('agentId') agentId: string, @Param('versionId') versionId: string, @CurrentUser() user: AuthUser) {
    return this.registry.activateVersion(workspaceId, agentId, versionId, user.userId);
  }

  @Get(':agentId/versions/:versionId/prompts')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  listPromptsForVersion(@WorkspaceId() workspaceId: string, @Param('agentId') agentId: string, @Param('versionId') versionId: string) {
    return this.registry.listPromptsForVersion(workspaceId, versionId);
  }

  @Post(':agentId/versions/:versionId/prompts')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  createPromptForVersion(@WorkspaceId() workspaceId: string, @Param('versionId') versionId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAgentPromptDto) {
    return this.registry.createPrompt(workspaceId, versionId, dto, user.userId);
  }

  @Get(':agentId/versions/:versionId/evaluations')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  listEvaluationsForVersion(@WorkspaceId() workspaceId: string, @Param('versionId') versionId: string) {
    return this.registry.listEvaluationsForVersion(workspaceId, versionId);
  }

  @Post(':agentId/versions/:versionId/evaluations')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  createEvaluationForVersion(@WorkspaceId() workspaceId: string, @Param('versionId') versionId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAgentEvaluationDto) {
    return this.registry.createEvaluationForVersion(workspaceId, versionId, dto, user.userId);
  }

  @Post(':agentId/versions/:versionId/evaluations/run')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  runEvaluation(@WorkspaceId() workspaceId: string, @Param('agentId') agentId: string, @Param('versionId') versionId: string, @CurrentUser() user: AuthUser, @Body() dto: RunAgentEvaluationDto) {
    return this.registry.runEvaluation(workspaceId, agentId, versionId, dto, user.userId);
  }

  @Post(':agentId/versions/:versionId/evaluations/:evaluationId/result')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  updateEvaluationResult(@WorkspaceId() workspaceId: string, @Param('versionId') versionId: string, @Param('evaluationId') evaluationId: string, @CurrentUser() user: AuthUser, @Body() dto: UpdateAgentEvaluationResultDto) {
    return this.registry.updateEvaluationResult(workspaceId, versionId, evaluationId, dto, user.userId);
  }

  @Post(':agentId/runs')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  createRun(@WorkspaceId() workspaceId: string, @Param('agentId') agentId: string, @CurrentUser() actor: AuthUser, @Body() dto: CreateAgentRunDto) {
    return this.registry.createRun(workspaceId, agentId, dto, actor.userId);
  }

  @Get(':agentId/runs')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  listRuns(@WorkspaceId() workspaceId: string, @Param('agentId') agentId: string) {
    return this.registry.listRuns(workspaceId, agentId);
  }

  @Get(':agentId/runs/:runId')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  getRun(@WorkspaceId() workspaceId: string, @Param('agentId') agentId: string, @Param('runId') runId: string) {
    return this.registry.getRun(workspaceId, agentId, runId);
  }

  @Post(':agentId/runs/:runId/cancel')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  cancelRun(@WorkspaceId() workspaceId: string, @Param('agentId') agentId: string, @Param('runId') runId: string, @CurrentUser() actor: AuthUser) {
    return this.registry.cancelRun(workspaceId, agentId, runId, actor.userId);
  }
  @Post(':agentId/runs/:runId/retry')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  retryRun(@WorkspaceId() workspaceId: string, @Param('agentId') agentId: string, @Param('runId') runId: string, @CurrentUser() actor: AuthUser) {
    return this.registry.retryRun(workspaceId, agentId, runId, actor.userId);
  }
}
