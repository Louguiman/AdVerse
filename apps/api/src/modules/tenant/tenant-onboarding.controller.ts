import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { TenantService } from './tenant.service';
import { AddOrganizationMemberDto, CreateOrganizationDto } from './dto/organization.dto';
import { CreateWorkspaceDto } from './dto/workspace.dto';
import { AcceptInvitationDto } from './dto/member.dto';

@UseGuards(JwtAuthGuard)
@Controller('tenant')
export class TenantOnboardingController {
  constructor(private readonly tenant: TenantService) {}

  @Post('organizations')
  createOrganization(@CurrentUser() user: AuthUser, @Body() dto: CreateOrganizationDto) {
    return this.tenant.createOrganization(dto, user.userId);
  }

  @Get('organizations')
  listOrganizations(@CurrentUser() user: AuthUser) {
    return this.tenant.listOrganizations(user.userId);
  }

  @Post('organizations/:organizationId/members')
  addOrganizationMember(
    @CurrentUser() user: AuthUser,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body() dto: AddOrganizationMemberDto,
  ) {
    return this.tenant.addOrganizationMember(organizationId, dto, user.userId);
  }

  @Get('organizations/:organizationId/members')
  listOrganizationMembers(
    @CurrentUser() user: AuthUser,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
  ) {
    return this.tenant.listOrganizationMembers(organizationId, user.userId);
  }

  @Get('organizations/:organizationId/workspaces')
  listOrganizationWorkspaces(
    @CurrentUser() user: AuthUser,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
  ) {
    return this.tenant.listOrganizationWorkspaces(organizationId, user.userId);
  }

  @Post('workspaces')
  createWorkspace(@CurrentUser() user: AuthUser, @Body() dto: CreateWorkspaceDto) {
    return this.tenant.createWorkspace(dto, user.userId);
  }

  @Post('invitations/accept')
  acceptInvitation(@CurrentUser() user: AuthUser, @Body() dto: AcceptInvitationDto) {
    return this.tenant.acceptInvitation(dto, { userId: user.userId, email: user.email });
  }
}
