import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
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
}
