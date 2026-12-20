import { Body, Controller, Get, Param, ParseEnumPipe, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { SupportTicketStatus } from '@adverse/database';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { TenantService } from './tenant.service';
import { UpdateWorkspaceDto } from './dto/workspace.dto';
import {
  CreateWorkspaceRoleDto,
  InviteWorkspaceMemberDto,
  SetMemberRoleDto,
  SetMemberStatusDto,
  UpdateWorkspaceRoleDto,
} from './dto/member.dto';
import { CreateFeatureFlagDto, CreateTenantPlanDto, SetEntitlementDto, SwitchPlanDto, UpdateFeatureFlagDto } from './dto/product.dto';
import { AddSupportMessageDto, CreateSupportTicketDto, UpdateSupportTicketDto } from './dto/support.dto';

type TenantRequest = Request & { workspacePermissions?: string[] };

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('tenant')
export class TenantWorkspaceController {
  constructor(private readonly tenant: TenantService) {}

  @Patch('workspace')
  @RequirePermissions(PERMISSIONS.WORKSPACE_MANAGE)
  updateWorkspace(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: UpdateWorkspaceDto) {
    return this.tenant.updateWorkspace(ws, dto, user.userId);
  }

  @Get('members')
  @RequirePermissions(PERMISSIONS.MEMBERS_MANAGE)
  listMembers(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser) {
    return this.tenant.listMembers(ws, user.userId);
  }

  @Post('invitations')
  @RequirePermissions(PERMISSIONS.MEMBERS_MANAGE)
  inviteMember(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: InviteWorkspaceMemberDto) {
    return this.tenant.inviteMember(ws, dto, user.userId);
  }

  @Get('invitations')
  @RequirePermissions(PERMISSIONS.MEMBERS_MANAGE)
  listInvitations(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser) {
    return this.tenant.listInvitations(ws, user.userId);
  }

  @Post('invitations/:invitationId/revoke')
  @RequirePermissions(PERMISSIONS.MEMBERS_MANAGE)
  revokeInvitation(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('invitationId', ParseUUIDPipe) invitationId: string,
  ) {
    return this.tenant.revokeInvitation(ws, invitationId, user.userId);
  }

  @Post('members/:memberId/role')
  @RequirePermissions(PERMISSIONS.MEMBERS_MANAGE)
  setMemberRole(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body() dto: SetMemberRoleDto,
  ) {
    return this.tenant.setMemberRole(ws, memberId, dto, user.userId);
  }

  @Post('members/:memberId/status')
  @RequirePermissions(PERMISSIONS.MEMBERS_MANAGE)
  setMemberStatus(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body() dto: SetMemberStatusDto,
  ) {
    return this.tenant.setMemberStatus(ws, memberId, dto, user.userId);
  }

  @Get('roles')
  @RequirePermissions(PERMISSIONS.ROLES_MANAGE)
  listRoles(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser) {
    return this.tenant.listRoles(ws, user.userId);
  }

  @Post('roles')
  @RequirePermissions(PERMISSIONS.ROLES_MANAGE)
  createRole(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Req() req: TenantRequest, @Body() dto: CreateWorkspaceRoleDto) {
    return this.tenant.createRole(ws, dto, user.userId, req.workspacePermissions ?? []);
  }

  @Patch('roles/:roleId')
  @RequirePermissions(PERMISSIONS.ROLES_MANAGE)
  updateRole(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Req() req: TenantRequest,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @Body() dto: UpdateWorkspaceRoleDto,
  ) {
    return this.tenant.updateRole(ws, roleId, dto, user.userId, req.workspacePermissions ?? []);
  }

  @Get('plans')
  @RequirePermissions(PERMISSIONS.PLANS_READ)
  listPlans() {
    return this.tenant.listPlans();
  }

  @Post('plans')
  @RequirePermissions(PERMISSIONS.PLANS_MANAGE)
  createPlan(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateTenantPlanDto) {
    return this.tenant.createPlan(ws, dto, user.userId);
  }

  @Get('subscription')
  @RequirePermissions(PERMISSIONS.PLANS_READ)
  getSubscription(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser) {
    return this.tenant.getSubscription(ws, user.userId);
  }

  @Post('subscription')
  @RequirePermissions(PERMISSIONS.PLANS_MANAGE)
  switchPlan(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: SwitchPlanDto) {
    return this.tenant.switchPlan(ws, dto, user.userId);
  }

  @Post('plans/:planKey/entitlements')
  @RequirePermissions(PERMISSIONS.PLANS_MANAGE)
  setEntitlement(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('planKey') planKey: string,
    @Body() dto: SetEntitlementDto,
  ) {
    return this.tenant.setEntitlement(ws, planKey, dto, user.userId);
  }

  @Get('feature-flags')
  @RequirePermissions(PERMISSIONS.FLAGS_READ)
  listFeatureFlags(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser) {
    return this.tenant.listFeatureFlags(ws, user.userId);
  }

  @Post('feature-flags')
  @RequirePermissions(PERMISSIONS.FLAGS_MANAGE)
  createFeatureFlag(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateFeatureFlagDto) {
    return this.tenant.createFeatureFlag(ws, dto, user.userId);
  }

  @Get('feature-flags/:key/evaluate')
  @RequirePermissions(PERMISSIONS.FLAGS_READ)
  evaluateFeatureFlag(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('key') key: string,
  ) {
    return this.tenant.evaluateFeatureFlag(ws, key, user.userId);
  }

  @Patch('feature-flags/:flagId')
  @RequirePermissions(PERMISSIONS.FLAGS_MANAGE)
  updateFeatureFlag(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('flagId', ParseUUIDPipe) flagId: string,
    @Body() dto: UpdateFeatureFlagDto,
  ) {
    return this.tenant.updateFeatureFlag(ws, flagId, dto, user.userId);
  }

  @Get('quotas')
  @RequirePermissions(PERMISSIONS.PLANS_READ)
  listQuotas(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser) {
    return this.tenant.listQuotas(ws, user.userId);
  }

  @Get('support/tickets')
  @RequirePermissions(PERMISSIONS.SUPPORT_READ)
  listSupportTickets(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Query('status', new ParseEnumPipe(SupportTicketStatus, { optional: true })) status?: SupportTicketStatus,
  ) {
    return this.tenant.listSupportTickets(ws, user.userId, status);
  }

  @Post('support/tickets')
  @RequirePermissions(PERMISSIONS.SUPPORT_MANAGE)
  createSupportTicket(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateSupportTicketDto) {
    return this.tenant.createSupportTicket(ws, dto, user.userId);
  }

  @Get('support/tickets/:ticketId')
  @RequirePermissions(PERMISSIONS.SUPPORT_READ)
  getSupportTicket(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
  ) {
    return this.tenant.getSupportTicket(ws, ticketId, user.userId);
  }

  @Post('support/tickets/:ticketId/messages')
  @RequirePermissions(PERMISSIONS.SUPPORT_MANAGE)
  addSupportMessage(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Body() dto: AddSupportMessageDto,
  ) {
    return this.tenant.addSupportMessage(ws, ticketId, dto, user.userId);
  }

  @Patch('support/tickets/:ticketId')
  @RequirePermissions(PERMISSIONS.SUPPORT_MANAGE)
  updateSupportTicket(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
    @Body() dto: UpdateSupportTicketDto,
  ) {
    return this.tenant.updateSupportTicket(ws, ticketId, dto, user.userId);
  }
}
