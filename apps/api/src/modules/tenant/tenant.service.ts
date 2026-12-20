import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes, timingSafeEqual } from 'crypto';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import {
  AuditLog,
  MemberStatus,
  Organization,
  OrganizationMember,
  OrganizationRole,
  seedWorkspaceRoles,
  TenantPlan,
  TenantPlanStatus,
  User,
  withWorkspaceContext,
  Workspace,
  WorkspaceInvitation,
  WorkspaceInvitationStatus,
  WorkspaceMember,
  WorkspaceRole,
  WorkspaceStatus,
  WorkspaceSubscription,
  WorkspaceSubscriptionStatus,
  WorkspaceType,
} from '@adverse/database';
import { sha256 } from '../../common/auth/tokens';
import { hasPermission } from '../../common/authz/permissions';
import { AddOrganizationMemberDto, CreateOrganizationDto } from './dto/organization.dto';
import { CreateWorkspaceDto, UpdateWorkspaceDto } from './dto/workspace.dto';
import {
  AcceptInvitationDto,
  CreateWorkspaceRoleDto,
  InviteWorkspaceMemberDto,
  SetMemberRoleDto,
  SetMemberStatusDto,
  UpdateWorkspaceRoleDto,
} from './dto/member.dto';

const PERMISSION_PATTERN = /^[a-z][a-z0-9_.-]{0,79}$/;

@Injectable()
export class TenantService {
  constructor(private readonly dataSource: DataSource) {}

  async createOrganization(dto: CreateOrganizationDto, userId: string) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        await manager.query(`SELECT set_config('app.user_id', $1, true)`, [userId]);
        const organizations = manager.getRepository(Organization);
        const members = manager.getRepository(OrganizationMember);
        const organization = await organizations.save(organizations.create({
          key: dto.key,
          name: dto.name,
          slug: dto.slug,
          settings: dto.settings ?? {},
          createdBy: userId,
        }));
        await members.save(members.create({
          organizationId: organization.id,
          userId,
          role: OrganizationRole.OWNER,
          status: MemberStatus.ACTIVE,
        }));
        return organization;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Organization key or slug already exists');
      throw error;
    }
  }

  async listOrganizations(userId: string) {
    return this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.user_id', $1, true)`, [userId]);
      return manager.getRepository(Organization).find({ order: { createdAt: 'DESC' } });
    });
  }

  async addOrganizationMember(organizationId: string, dto: AddOrganizationMemberDto, userId: string) {
    return this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.user_id', $1, true)`, [userId]);
      await this.requireOrganizationManager(manager, organizationId, userId);
      const user = await manager.getRepository(User).findOne({ where: { email: dto.email.toLowerCase() } });
      if (!user) throw new NotFoundException('User not found');
      const members = manager.getRepository(OrganizationMember);
      const existing = await members.findOne({ where: { organizationId, userId: user.id } });
      if (existing) throw new ConflictException('Organization member already exists');
      const member = await members.save(members.create({
        organizationId,
        userId: user.id,
        role: dto.role ?? OrganizationRole.MEMBER,
        status: MemberStatus.ACTIVE,
      }));
      return member;
    });
  }

  async listOrganizationMembers(organizationId: string, userId: string) {
    return this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.user_id', $1, true)`, [userId]);
      await this.requireOrganizationAccess(manager, organizationId, userId);
      return manager.query(
        `SELECT om.id, om.organization_id as "organizationId", om.role, om.status,
                u.email, u.full_name as "fullName", om.created_at as "createdAt"
         FROM organization_members om
         JOIN users u ON u.id = om.user_id
         WHERE om.organization_id = $1
         ORDER BY om.created_at DESC`,
        [organizationId],
      );
    });
  }

  async listOrganizationWorkspaces(organizationId: string, userId: string) {
    return this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.user_id', $1, true)`, [userId]);
      await this.requireOrganizationAccess(manager, organizationId, userId);
      return manager.query(
        `SELECT id, name, slug, type, status, organization_id as "organizationId"
         FROM workspaces
         WHERE organization_id = $1
         ORDER BY created_at DESC`,
        [organizationId],
      );
    });
  }

  async createWorkspace(dto: CreateWorkspaceDto, userId: string) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        await manager.query(`SELECT set_config('app.user_id', $1, true)`, [userId]);
        if (dto.organizationId) await this.requireOrganizationAccess(manager, dto.organizationId, userId);
        const workspaces = manager.getRepository(Workspace);
        const workspace = await workspaces.save(workspaces.create({
          name: dto.name,
          slug: dto.slug,
          type: dto.type ?? WorkspaceType.INTERNAL,
          status: WorkspaceStatus.ACTIVE,
          organizationId: dto.organizationId ?? null,
          settings: dto.settings ?? {},
        }));

        await manager.query(`SELECT set_config('app.workspace_id', $1, true)`, [workspace.id]);
        await this.seedWorkspaceRoles(manager, workspace.id);

        const owner = await manager.getRepository(WorkspaceRole).findOne({
          where: { workspaceId: workspace.id, key: 'owner' },
        });
        if (!owner) throw new Error('Owner role missing after seed');

        const members = manager.getRepository(WorkspaceMember);
        await members.save(members.create({
          workspaceId: workspace.id,
          userId,
          roleId: owner.id,
          status: MemberStatus.ACTIVE,
        }));

        const plan = await manager.getRepository(TenantPlan).findOne({
          where: { key: 'starter', status: TenantPlanStatus.ACTIVE },
        });
        if (!plan) throw new Error('Starter plan missing');
        const subscription = await manager.getRepository(WorkspaceSubscription).save({
          workspaceId: workspace.id,
          planId: plan.id,
          status: WorkspaceSubscriptionStatus.ACTIVE,
          startedAt: new Date(),
          currentPeriodEnd: null,
          metadata: {},
        });

        if (dto.organizationId) {
          const organization = await manager.getRepository(Organization).findOne({ where: { id: dto.organizationId } });
          if (!organization) throw new NotFoundException('Organization not found');
          if (organization.createdBy === userId) {
            const organizationMembers = manager.getRepository(OrganizationMember);
            const existing = await organizationMembers.findOne({ where: { organizationId: dto.organizationId, userId } });
            if (!existing) {
              await organizationMembers.save(organizationMembers.create({
                organizationId: dto.organizationId,
                userId,
                role: OrganizationRole.OWNER,
                status: MemberStatus.ACTIVE,
              }));
            }
          }
        }

        await this.audit(manager, workspace.id, userId, 'tenant.workspace.created', 'workspace', workspace.id, {
          organizationId: workspace.organizationId,
          plan: plan.key,
        });

        return {
          workspace: {
            id: workspace.id,
            name: workspace.name,
            slug: workspace.slug,
            type: workspace.type,
            organizationId: workspace.organizationId,
          },
          role: owner.key,
          permissions: owner.permissions,
          subscription: { id: subscription.id, plan: plan.key, status: subscription.status },
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Workspace slug already exists');
      throw error;
    }
  }

  async updateWorkspace(workspaceId: string, dto: UpdateWorkspaceDto, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const workspaces = manager.getRepository(Workspace);
      const workspace = await workspaces.findOne({ where: { id: workspaceId } });
      if (!workspace) throw new NotFoundException('Workspace not found');
      if (dto.name !== undefined) workspace.name = dto.name;
      if (dto.settings !== undefined) workspace.settings = dto.settings;
      if (dto.archived !== undefined) {
        workspace.status = dto.archived ? WorkspaceStatus.ARCHIVED : WorkspaceStatus.ACTIVE;
      }
      const saved = await workspaces.save(workspace);
      await this.audit(manager, workspaceId, userId, 'tenant.workspace.updated', 'workspace', workspaceId, {
        archived: dto.archived,
      });
      return saved;
    });
  }

  async listMembers(workspaceId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      return manager.query(
        `SELECT wm.id, wm.workspace_id as "workspaceId", wm.user_id as "userId",
                u.email, u.full_name as "fullName", r.key as role, r.name as "roleName",
                wm.status, wm.created_at as "createdAt"
         FROM workspace_members wm
         JOIN users u ON u.id = wm.user_id
         JOIN workspace_roles r ON r.id = wm.role_id AND r.workspace_id = wm.workspace_id
         WHERE wm.workspace_id = $1
         ORDER BY wm.created_at DESC`,
        [workspaceId],
      );
    });
  }

  async inviteMember(workspaceId: string, dto: InviteWorkspaceMemberDto, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      await this.findRole(manager, workspaceId, dto.roleId);
      const members = manager.getRepository(WorkspaceMember);
      const user = await manager.getRepository(User).findOne({ where: { email: dto.email.toLowerCase() } });
      if (user) {
        const existing = await members.findOne({ where: { workspaceId, userId: user.id } });
        if (existing) throw new ConflictException('User is already a workspace member');
      }
      const invitations = manager.getRepository(WorkspaceInvitation);
      const pending = await invitations.findOne({
        where: { workspaceId, email: dto.email.toLowerCase(), status: WorkspaceInvitationStatus.PENDING },
      });
      if (pending) throw new ConflictException('Pending invitation already exists');

      const token = randomBytes(32).toString('base64url');
      const invitation = await invitations.save(invitations.create({
        workspaceId,
        email: dto.email.toLowerCase(),
        roleId: dto.roleId,
        tokenHash: sha256(token),
        invitedBy: userId,
        expiresAt: new Date(Date.now() + (dto.expiresInDays ?? 7) * 86_400_000),
        acceptedAt: null,
        acceptedBy: null,
        metadata: dto.metadata ?? {},
      }));
      await this.audit(manager, workspaceId, userId, 'tenant.invitation.created', 'workspace_invitation', invitation.id, {
        email: invitation.email,
        roleId: invitation.roleId,
      });
      return { ...invitation, token };
    });
  }

  async listInvitations(workspaceId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      return manager.query(
        `SELECT wi.id, wi.workspace_id as "workspaceId", wi.email, wi.role_id as "roleId",
                r.key as role, wi.status, wi.invited_by as "invitedBy", wi.expires_at as "expiresAt",
                wi.accepted_at as "acceptedAt", wi.accepted_by as "acceptedBy", wi.metadata
         FROM workspace_invitations wi
         JOIN workspace_roles r ON r.id = wi.role_id AND r.workspace_id = wi.workspace_id
         WHERE wi.workspace_id = $1
         ORDER BY wi.created_at DESC`,
        [workspaceId],
      );
    });
  }

  async acceptInvitation(dto: AcceptInvitationDto, user: { userId: string; email: string }) {
    return withWorkspaceContext(this.dataSource, { workspaceId: dto.workspaceId, userId: user.userId }, async (manager) => {
      const invitations = manager.getRepository(WorkspaceInvitation);
      const invitation = await invitations.findOne({
        where: { id: dto.invitationId, workspaceId: dto.workspaceId },
      });
      if (!invitation) throw new NotFoundException('Invitation not found');

      const expected = Buffer.from(invitation.tokenHash, 'hex');
      const actual = Buffer.from(sha256(dto.token), 'hex');
      if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
        throw new ForbiddenException('Invalid invitation token');
      }
      if (invitation.status !== WorkspaceInvitationStatus.PENDING) {
        throw new ConflictException('Invitation is not pending');
      }
      if (invitation.expiresAt.getTime() <= Date.now()) {
        invitation.status = WorkspaceInvitationStatus.EXPIRED;
        await invitations.save(invitation);
        throw new BadRequestException('Invitation expired');
      }
      if (invitation.email.toLowerCase() !== user.email.toLowerCase()) {
        throw new ForbiddenException('Invitation email does not match authenticated user');
      }
      await this.findRole(manager, dto.workspaceId, invitation.roleId);

      const members = manager.getRepository(WorkspaceMember);
      const existing = await members.findOne({ where: { workspaceId: dto.workspaceId, userId: user.userId } });
      if (!existing) {
        await members.save(members.create({
          workspaceId: dto.workspaceId,
          userId: user.userId,
          roleId: invitation.roleId,
          status: MemberStatus.ACTIVE,
        }));
      }

      invitation.status = WorkspaceInvitationStatus.ACCEPTED;
      invitation.acceptedAt = new Date();
      invitation.acceptedBy = user.userId;
      await invitations.save(invitation);
      await this.audit(manager, dto.workspaceId, user.userId, 'tenant.invitation.accepted', 'workspace_invitation', invitation.id, {
        email: invitation.email,
      });
      return { workspaceId: dto.workspaceId, userId: user.userId, roleId: invitation.roleId, status: MemberStatus.ACTIVE };
    });
  }

  async revokeInvitation(workspaceId: string, invitationId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const invitations = manager.getRepository(WorkspaceInvitation);
      const invitation = await invitations.findOne({ where: { id: invitationId, workspaceId } });
      if (!invitation) throw new NotFoundException('Invitation not found');
      if (invitation.status === WorkspaceInvitationStatus.ACCEPTED) {
        throw new ConflictException('Accepted invitations cannot be revoked');
      }
      invitation.status = WorkspaceInvitationStatus.REVOKED;
      const saved = await invitations.save(invitation);
      await this.audit(manager, workspaceId, userId, 'tenant.invitation.revoked', 'workspace_invitation', invitationId, {});
      return saved;
    });
  }

  async setMemberRole(workspaceId: string, memberId: string, dto: SetMemberRoleDto, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const members = manager.getRepository(WorkspaceMember);
      const member = await members.findOne({ where: { id: memberId, workspaceId } });
      if (!member) throw new NotFoundException('Workspace member not found');
      const currentRole = await this.findRole(manager, workspaceId, member.roleId);
      if (currentRole.key === 'owner') throw new ForbiddenException('Owner membership cannot be changed');
      const nextRole = await this.findRole(manager, workspaceId, dto.roleId);
      if (nextRole.key === 'owner') throw new ForbiddenException('Owner role cannot be assigned');
      member.roleId = nextRole.id;
      const saved = await members.save(member);
      await this.audit(manager, workspaceId, userId, 'tenant.member.role_changed', 'workspace_member', memberId, {
        role: nextRole.key,
      });
      return saved;
    });
  }

  async setMemberStatus(workspaceId: string, memberId: string, dto: SetMemberStatusDto, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const members = manager.getRepository(WorkspaceMember);
      const member = await members.findOne({ where: { id: memberId, workspaceId } });
      if (!member) throw new NotFoundException('Workspace member not found');
      const role = await this.findRole(manager, workspaceId, member.roleId);
      if (role.key === 'owner') throw new ForbiddenException('Owner membership cannot be changed');
      member.status = dto.status;
      const saved = await members.save(member);
      await this.audit(manager, workspaceId, userId, 'tenant.member.status_changed', 'workspace_member', memberId, {
        status: dto.status,
      });
      return saved;
    });
  }

  async listRoles(workspaceId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      return manager.getRepository(WorkspaceRole).find({ where: { workspaceId }, order: { createdAt: 'DESC' } });
    });
  }

  async createRole(workspaceId: string, dto: CreateWorkspaceRoleDto, userId: string, actorPermissions: string[]) {
    this.assertGrantablePermissions(dto.permissions, actorPermissions);
    try {
      return await withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
        const roles = manager.getRepository(WorkspaceRole);
        const role = await roles.save(roles.create({
          workspaceId,
          key: dto.key,
          name: dto.name,
          permissions: dto.permissions,
          isSystem: false,
        }));
        await this.audit(manager, workspaceId, userId, 'tenant.role.created', 'workspace_role', role.id, {
          key: role.key,
        });
        return role;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Workspace role key already exists');
      throw error;
    }
  }

  async updateRole(
    workspaceId: string,
    roleId: string,
    dto: UpdateWorkspaceRoleDto,
    userId: string,
    actorPermissions: string[],
  ) {
    if (dto.permissions) this.assertGrantablePermissions(dto.permissions, actorPermissions);
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const roles = manager.getRepository(WorkspaceRole);
      const role = await roles.findOne({ where: { id: roleId, workspaceId } });
      if (!role) throw new NotFoundException('Workspace role not found');
      if (role.isSystem) throw new ForbiddenException('System roles cannot be modified');
      if (dto.name !== undefined) role.name = dto.name;
      if (dto.permissions !== undefined) role.permissions = dto.permissions;
      const saved = await roles.save(role);
      await this.audit(manager, workspaceId, userId, 'tenant.role.updated', 'workspace_role', roleId, {});
      return saved;
    });
  }

  private async seedWorkspaceRoles(manager: EntityManager, workspaceId: string) {
    await seedWorkspaceRoles(manager, workspaceId);
  }

  private async findRole(manager: EntityManager, workspaceId: string, roleId: string) {
    const role = await manager.getRepository(WorkspaceRole).findOne({ where: { id: roleId, workspaceId } });
    if (!role) throw new NotFoundException('Workspace role not found');
    return role;
  }

  private async requireOrganizationAccess(
    manager: EntityManager,
    organizationId: string,
    userId: string,
  ) {
    const organization = await manager.getRepository(Organization).findOne({ where: { id: organizationId } });
    if (!organization) throw new NotFoundException('Organization not found');
    if (organization.createdBy !== userId) {
      const rows: Array<{ id: string }> = await manager.query(
        `SELECT 1 as id
         FROM workspaces w
         JOIN workspace_members wm ON wm.workspace_id = w.id
         WHERE w.organization_id = $1 AND wm.user_id = $2 AND wm.status = 'active'
         LIMIT 1`,
        [organizationId, userId],
      );
      if (rows.length === 0) throw new NotFoundException('Organization not found');
    }
    return organization;
  }

  private async requireOrganizationManager(
    manager: EntityManager,
    organizationId: string,
    userId: string,
  ) {
    const organization = await this.requireOrganizationAccess(manager, organizationId, userId);
    if (organization.createdBy === userId) return;
    const rows: Array<{ role: OrganizationRole }> = await manager.query(
      `SELECT role FROM organization_members
       WHERE organization_id = $1 AND user_id = $2 AND status = 'active'`,
      [organizationId, userId],
    );
    const role = rows[0]?.role;
    if (role !== OrganizationRole.OWNER && role !== OrganizationRole.ADMIN) {
      throw new ForbiddenException('Organization access denied');
    }
  }

  private assertGrantablePermissions(permissions: string[], actorPermissions: string[]) {
    for (const permission of permissions) {
      if (permission === '*' || !PERMISSION_PATTERN.test(permission)) {
        throw new BadRequestException(`Invalid permission: ${permission}`);
      }
      if (!actorPermissions.includes('*') && !hasPermission(actorPermissions, permission)) {
        throw new ForbiddenException(`Cannot grant permission: ${permission}`);
      }
    }
  }

  private async audit(
    manager: EntityManager,
    workspaceId: string,
    actorId: string,
    action: string,
    resourceType: string,
    resourceId: string,
    metadata: Record<string, unknown>,
  ) {
    await manager.getRepository(AuditLog).insert({
      workspaceId,
      actorId,
      action,
      resourceType,
      resourceId,
      metadata: metadata as any,
      ipAddress: null,
    });
  }
}

function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const code = (error.driverError as { code?: string } | undefined)?.code;
  return code === '23505';
}
