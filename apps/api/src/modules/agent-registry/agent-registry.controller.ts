import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { AgentRegistryService } from './agent-registry.service';
import { AgentRegistryFeatureGuard } from './agent-registry-feature.guard';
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
import { CreateAgentPromptDto } from './dto/create-agent-prompt.dto';
import { CreateAgentEvaluationDto, RecordAgentEvaluationResultDto } from './dto/create-agent-evaluation.dto';
import { CreateAgentToolDto } from './dto/create-agent-tool.dto';
import { CreateAgentModelPolicyDto } from './dto/create-agent-model-policy.dto';

@UseGuards(AgentRegistryFeatureGuard, JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller()
export class AgentRegistryController {
  constructor(private readonly registry: AgentRegistryService) {}

  @Get('agents')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  listAgents(@WorkspaceId() ws: string) {
    return this.registry.listDefinitions(ws);
  }

  @Post('agents')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  createAgent(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAgentDefinitionDto) {
    return this.registry.createDefinition(ws, dto, user.userId);
  }

  @Get('agents/:agentId')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  getAgent(@WorkspaceId() ws: string, @Param('agentId') agentId: string) {
    return this.registry.getDefinition(ws, agentId);
  }

  @Get('agents/:agentId/versions')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  listVersions(@WorkspaceId() ws: string, @Param('agentId') agentId: string) {
    return this.registry.listVersions(ws, agentId);
  }

  @Post('agents/:agentId/versions')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  createVersion(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
    @Body() dto: CreateAgentVersionDto,
  ) {
    return this.registry.createVersion(ws, agentId, dto, user.userId);
  }

  @Get('agents/:agentId/versions/:versionId/prompts')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  listPrompts(@WorkspaceId() ws: string, @Param('agentId') agentId: string, @Param('versionId') versionId: string) {
    return this.registry.listPrompts(ws, agentId, versionId);
  }

  @Post('agents/:agentId/versions/:versionId/prompts')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  upsertPrompt(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
    @Param('versionId') versionId: string,
    @Body() dto: CreateAgentPromptDto,
  ) {
    return this.registry.upsertPrompt(ws, agentId, versionId, dto, user.userId);
  }

  @Post('agents/:agentId/versions/:versionId/validate')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  validateVersion(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
    @Param('versionId') versionId: string,
  ) {
    return this.registry.validateVersion(ws, agentId, versionId, user.userId);
  }

  @Post('agents/:agentId/versions/:versionId/activate')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  activateVersion(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
    @Param('versionId') versionId: string,
  ) {
    return this.registry.activateVersion(ws, agentId, versionId, user.userId);
  }

  @Get('agents/:agentId/versions/:versionId/evaluations')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  listEvaluations(@WorkspaceId() ws: string, @Param('agentId') agentId: string, @Param('versionId') versionId: string) {
    return this.registry.listEvaluations(ws, agentId, versionId);
  }

  @Post('agents/:agentId/versions/:versionId/evaluations')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  createEvaluation(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
    @Param('versionId') versionId: string,
    @Body() dto: CreateAgentEvaluationDto,
  ) {
    return this.registry.createEvaluation(ws, agentId, versionId, dto, user.userId);
  }

  @Post('agents/:agentId/versions/:versionId/evaluations/:evaluationId/result')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  recordEvaluationResult(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('agentId') agentId: string,
    @Param('versionId') versionId: string,
    @Param('evaluationId') evaluationId: string,
    @Body() dto: RecordAgentEvaluationResultDto,
  ) {
    return this.registry.recordEvaluationResult(ws, agentId, versionId, evaluationId, dto, user.userId);
  }

  @Get('agent-tools')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  listTools(@WorkspaceId() ws: string) {
    return this.registry.listTools(ws);
  }

  @Post('agent-tools')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  createTool(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAgentToolDto) {
    return this.registry.createTool(ws, dto, user.userId);
  }

  @Get('agent-model-policies')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  listModelPolicies(@WorkspaceId() ws: string) {
    return this.registry.listModelPolicies(ws);
  }

  @Post('agent-model-policies')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  createModelPolicy(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAgentModelPolicyDto) {
    return this.registry.createModelPolicy(ws, dto, user.userId);
  }
}
