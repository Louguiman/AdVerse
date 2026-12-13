import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { IntelligenceService } from './intelligence.service';
import { CollectSignalsDto } from './dto/collect-signals.dto';
import { EvaluateOpportunityDto } from './dto/evaluate-opportunity.dto';
import { ReplayDeadLettersDto } from './dto/replay-dead-letters.dto';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller()
export class IntelligenceController {
  constructor(private readonly intelligence: IntelligenceService) {}

  @Post('signals/collect')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  collect(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CollectSignalsDto) { return this.intelligence.requestCollection(ws, dto, user.userId); }

  @Post('opportunities/:id/evaluate')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  evaluate(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: EvaluateOpportunityDto) { return this.intelligence.requestEvaluation(ws, id, dto, user.userId); }

  @Get('intelligence/jobs')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  jobs(@WorkspaceId() ws: string) { return this.intelligence.listJobs(ws); }

  @Get('intelligence/jobs/:id')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  job(@WorkspaceId() ws: string, @Param('id') id: string) { return this.intelligence.getJob(ws, id); }

  @Post('intelligence/jobs/:id/retry')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  retry(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('id') id: string) { return this.intelligence.retryJob(ws, id, user.userId); }

  @Post('intelligence/jobs/:id/cancel')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  cancel(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('id') id: string) { return this.intelligence.cancelJob(ws, id, user.userId); }

  @Get('intelligence/dead-letters')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  listDeadLetters(@WorkspaceId() ws: string) { return this.intelligence.listDeadLetters(ws); }

  @Post('intelligence/dead-letters/replay')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  replayDeadLetters(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: ReplayDeadLettersDto) { return this.intelligence.replayDeadLetters(ws, dto, user.userId); }
}
