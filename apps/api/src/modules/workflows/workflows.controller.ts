import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import { WorkflowsService } from './workflows.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { CreateWorkflowDefinitionDto } from './dto/create-workflow-definition.dto';
import { CreateWorkflowRunDto } from './dto/create-workflow-run.dto';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller()
export class WorkflowsController {
  constructor(private readonly workflows: WorkflowsService) {}

  @Get('workflow-graphs')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  listGraphs() { return this.workflows.listGraphs(); }

  @Get('workflow-definitions')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  listDefinitions(@WorkspaceId() ws: string) { return this.workflows.listDefinitions(ws); }

  @Get('workflow-definitions/:definitionId')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  getDefinition(@WorkspaceId() ws: string, @Param('definitionId') definitionId: string) { return this.workflows.getDefinition(ws, definitionId); }

  @Post('workflow-definitions')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  createDefinition(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateWorkflowDefinitionDto) {
    return this.workflows.createDefinition(ws, dto, user.userId);
  }

  @Post('workflow-definitions/:definitionId/runs')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  createRun(@WorkspaceId() ws: string, @Param('definitionId') definitionId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateWorkflowRunDto) {
    return this.workflows.createRun(ws, definitionId, dto, user.userId);
  }

  @Get('workflow-runs')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  listRuns(@WorkspaceId() ws: string) { return this.workflows.listRuns(ws); }

  @Get('workflow-runs/:runId')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  getRun(@WorkspaceId() ws: string, @Param('runId') runId: string) { return this.workflows.getRun(ws, runId); }

  @Post('workflow-runs/:runId/cancel')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  cancelRun(@WorkspaceId() ws: string, @Param('runId') runId: string, @CurrentUser() user: AuthUser) { return this.workflows.cancelRun(ws, runId, user.userId); }

  @Post('workflow-runs/:runId/resume')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  resumeRun(@WorkspaceId() ws: string, @Param('runId') runId: string, @CurrentUser() user: AuthUser) { return this.workflows.resumeRun(ws, runId, user.userId); }
}
