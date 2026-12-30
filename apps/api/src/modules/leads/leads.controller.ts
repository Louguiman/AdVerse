import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { LeadsService } from './leads.service';
import { CreateLeadEventDto, CreateRecipientDto, LeadTransitionDto, RecipientConsentDto, ResolveDisputeDto } from './dto/leads.dto';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller()
export class LeadsController {
  constructor(private readonly service: LeadsService) {}

  @Get('leads/recipients')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  recipients(@WorkspaceId() ws: string) { return this.service.listRecipients(ws); }

  @Post('leads/recipients')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createRecipient(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Body() dto: CreateRecipientDto) { return this.service.createRecipient(ws, dto, u.userId); }

  @Post('leads/recipients/:id/consent')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  recipientConsent(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: RecipientConsentDto) { return this.service.updateRecipientConsent(ws, id, dto, u.userId); }

  @Post('leads/retention/sweep')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  sweepRetention(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser) { return this.service.sweepRetention(ws, u.userId); }

  @Get('leads/events')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  events(@WorkspaceId() ws: string, @Query('recipientId') recipientId?: string) { return this.service.listEvents(ws, recipientId); }

  @Post('leads/events')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  createEvent(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Body() dto: CreateLeadEventDto) { return this.service.createEvent(ws, dto, u.userId); }

  @Post('leads/events/:id/transition')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  transitionEvent(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: LeadTransitionDto) { return this.service.transitionEvent(ws, id, dto, u.userId); }

  @Get('leads/disputes')
  @RequirePermissions(PERMISSIONS.MONETIZATION_READ)
  disputes(@WorkspaceId() ws: string) { return this.service.listDisputes(ws); }

  @Post('leads/disputes/:id/resolve')
  @RequirePermissions(PERMISSIONS.MONETIZATION_MANAGE)
  resolveDispute(@WorkspaceId() ws: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: ResolveDisputeDto) { return this.service.resolveDispute(ws, id, dto, u.userId); }
}
