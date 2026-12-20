import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes, timingSafeEqual } from 'crypto';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import {
  AuditLog,
  MemberStatus,
  Organization,
  OrganizationMember,
  OrganizationRole,
  OutboxEvent,
  PlanEntitlement,
  seedWorkspaceRoles,
  SupportTicket,
  SupportTicketMessage,
  SupportTicketPriority,
  SupportTicketStatus,
  TenantPlan,
  TenantPlanStatus,
  User,
  withWorkspaceContext,
  Workspace,
  WorkspaceInvitation,
  WorkspaceInvitationStatus,
  WorkspaceMember,
  WorkspaceFeatureFlag,
  WorkspaceQuotaCounter,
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
import { CreateFeatureFlagDto, CreateTenantPlanDto, SetEntitlementDto, SwitchPlanDto, UpdateFeatureFlagDto } from './dto/product.dto';
import { AddSupportMessageDto, CreateSupportTicketDto, UpdateSupportTicketDto } from './dto/support.dto';

const PERMISSION_PATTERN = /^[a-z][a-z0-9_.-]{0,79}$/;

const RESOURCE_ENTITLEMENTS: Record<string, string> = {
  workspaces: 'max_workspaces',
  members: 'max_members',
  assets: 'max_assets',
  'api.requests': 'api_requests_per_minute',
  'agent.runs': 'agent_runs_per_month',
};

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
        await this.emitOutbox(manager, workspace.id, 'tenant.workspace.created', 'workspace', workspace.id, {
          workspaceId: workspace.id,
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
      await this.enforceMemberLimit(manager, workspaceId);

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
      await this.emitOutbox(manager, dto.workspaceId, 'tenant.invitation.accepted', 'workspace_invitation', invitation.id, {
        workspaceId: dto.workspaceId,
        invitationId: invitation.id,
        userId: user.userId,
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

  async listPlans() {
    return this.dataSource.transaction(async (manager) => {
      const plans = await manager.getRepository(TenantPlan).find({ where: { status: TenantPlanStatus.ACTIVE }, order: { createdAt: 'ASC' } });
      const entitlements = await manager.getRepository(PlanEntitlement).find({ order: { key: 'ASC' } });
      return plans.map((plan) => ({
        id: plan.id,
        key: plan.key,
        name: plan.name,
        description: plan.description,
        status: plan.status,
        limits: plan.limits,
        entitlements: entitlements
          .filter((entitlement) => entitlement.planId === plan.id)
          .map((entitlement) => ({ key: entitlement.key, value: entitlement.value, metadata: entitlement.metadata })),
      }));
    });
  }

  async createPlan(workspaceId: string, dto: CreateTenantPlanDto, userId: string) {
    try {
      return await withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
        const plans = manager.getRepository(TenantPlan);
        const plan = await plans.save(plans.create({
          key: dto.key,
          name: dto.name,
          description: dto.description ?? null,
          status: dto.status ?? TenantPlanStatus.ACTIVE,
          limits: dto.limits ?? {},
          metadata: dto.metadata ?? {},
        }));
        await this.audit(manager, workspaceId, userId, 'tenant.plan.created', 'tenant_plan', plan.id, { key: plan.key });
        return plan;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Tenant plan key already exists');
      throw error;
    }
  }

  async getSubscription(workspaceId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const subscription = await this.findActiveSubscription(manager, workspaceId);
      if (!subscription) return null;
      const plan = await manager.getRepository(TenantPlan).findOne({ where: { id: subscription.planId } });
      if (!plan) return null;
      const entitlements = await manager.getRepository(PlanEntitlement).find({ where: { planId: plan.id }, order: { key: 'ASC' } });
      return {
        id: subscription.id,
        status: subscription.status,
        startedAt: subscription.startedAt,
        currentPeriodEnd: subscription.currentPeriodEnd,
        plan: { id: plan.id, key: plan.key, name: plan.name, limits: plan.limits },
        entitlements: entitlements.map((entitlement) => ({ key: entitlement.key, value: entitlement.value, metadata: entitlement.metadata })),
      };
    });
  }

  async switchPlan(workspaceId: string, dto: SwitchPlanDto, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const plan = await manager.getRepository(TenantPlan).findOne({
        where: { key: dto.planKey, status: TenantPlanStatus.ACTIVE },
      });
      if (!plan) throw new NotFoundException('Tenant plan not found');

      const subscriptions = manager.getRepository(WorkspaceSubscription);
      const all = await subscriptions.find({ where: { workspaceId }, order: { createdAt: 'DESC' } });
      const active = all.find((row) => row.status === WorkspaceSubscriptionStatus.ACTIVE || row.status === WorkspaceSubscriptionStatus.TRIALING);
      if (active?.planId === plan.id) {
        return { id: active.id, planId: plan.id, planKey: plan.key, status: active.status, deduped: true };
      }
      if (active) {
        active.status = WorkspaceSubscriptionStatus.CANCELED;
        await subscriptions.save(active);
      }

      let next = all.find((row) => row.planId === plan.id);
      if (!next) {
        next = subscriptions.create({
          workspaceId,
          planId: plan.id,
          status: WorkspaceSubscriptionStatus.ACTIVE,
          startedAt: new Date(),
          currentPeriodEnd: null,
          metadata: {},
        });
      } else {
        next.status = WorkspaceSubscriptionStatus.ACTIVE;
        next.startedAt = new Date();
      }
      const saved = await subscriptions.save(next);
      await this.audit(manager, workspaceId, userId, 'tenant.subscription.changed', 'workspace_subscription', saved.id, {
        plan: plan.key,
      });
      await this.emitOutbox(manager, workspaceId, 'tenant.subscription.changed', 'workspace_subscription', saved.id, {
        workspaceId,
        subscriptionId: saved.id,
        plan: plan.key,
      });
      return { id: saved.id, planId: plan.id, planKey: plan.key, status: saved.status, deduped: false };
    });
  }

  async setEntitlement(workspaceId: string, planKey: string, dto: SetEntitlementDto, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const plan = await manager.getRepository(TenantPlan).findOne({ where: { key: planKey } });
      if (!plan) throw new NotFoundException('Tenant plan not found');
      const entitlements = manager.getRepository(PlanEntitlement);
      let entitlement = await entitlements.findOne({ where: { planId: plan.id, key: dto.key } });
      if (!entitlement) {
        entitlement = entitlements.create({ planId: plan.id, key: dto.key, value: dto.value, metadata: dto.metadata ?? {} });
      } else {
        entitlement.value = dto.value;
        if (dto.metadata !== undefined) entitlement.metadata = dto.metadata;
      }
      const saved = await entitlements.save(entitlement);
      await this.audit(manager, workspaceId, userId, 'tenant.entitlement.changed', 'plan_entitlement', saved.id, {
        plan: planKey,
        key: saved.key,
        value: saved.value,
      });
      return saved;
    });
  }

  async listFeatureFlags(workspaceId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      return manager.getRepository(WorkspaceFeatureFlag).find({ where: { workspaceId }, order: { key: 'ASC' } });
    });
  }

  async createFeatureFlag(workspaceId: string, dto: CreateFeatureFlagDto, userId: string) {
    try {
      return await withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
        const flags = manager.getRepository(WorkspaceFeatureFlag);
        const flag = await flags.save(flags.create({
          workspaceId,
          key: dto.key,
          enabled: dto.enabled,
          rollout: dto.rollout,
          description: dto.description ?? null,
          metadata: dto.metadata ?? {},
        }));
        await this.audit(manager, workspaceId, userId, 'tenant.feature_flag.created', 'workspace_feature_flag', flag.id, { key: flag.key });
        return flag;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Feature flag key already exists');
      throw error;
    }
  }

  async updateFeatureFlag(workspaceId: string, flagId: string, dto: UpdateFeatureFlagDto, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const flags = manager.getRepository(WorkspaceFeatureFlag);
      const flag = await flags.findOne({ where: { id: flagId, workspaceId } });
      if (!flag) throw new NotFoundException('Feature flag not found');
      if (dto.enabled !== undefined) flag.enabled = dto.enabled;
      if (dto.rollout !== undefined) flag.rollout = dto.rollout;
      if (dto.description !== undefined) flag.description = dto.description;
      if (dto.metadata !== undefined) flag.metadata = dto.metadata;
      const saved = await flags.save(flag);
      await this.audit(manager, workspaceId, userId, 'tenant.feature_flag.updated', 'workspace_feature_flag', flagId, {});
      return saved;
    });
  }

  async evaluateFeatureFlag(workspaceId: string, key: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const flag = await manager.getRepository(WorkspaceFeatureFlag).findOne({ where: { workspaceId, key } });
      if (!flag) return { key, enabled: false, reason: 'missing' };
      if (!flag.enabled) return { key, enabled: false, reason: 'disabled' };
      const threshold = BigInt(rolloutToBasisPoints(flag.rollout));
      const hash = sha256(`${workspaceId}:${key}:${userId}`).slice(0, 8);
      const bucket = BigInt(`0x${hash}`) % 10_000n;
      return { key, enabled: bucket < threshold, reason: 'rollout', bucket: Number(bucket), rollout: flag.rollout };
    });
  }

  async listQuotas(workspaceId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const subscription = await this.findActiveSubscription(manager, workspaceId);
      const entitlements = subscription
        ? await manager.getRepository(PlanEntitlement).find({ where: { planId: subscription.planId } })
        : [];
      const counters = await manager.getRepository(WorkspaceQuotaCounter).find({ where: { workspaceId }, order: { createdAt: 'DESC' } });
      const keys = new Set([...Object.keys(RESOURCE_ENTITLEMENTS), ...counters.map((counter) => counter.resourceKey)]);
      return Array.from(keys).sort().map((resourceKey) => {
        const counter = counters.find((row) => row.resourceKey === resourceKey);
        const entitlement = entitlements.find((row) => row.key === RESOURCE_ENTITLEMENTS[resourceKey]);
        return {
          resourceKey,
          used: counter?.used ?? 0,
          limit: entitlement ? Number(entitlement.value) : (counter?.limitValue ?? null),
          windowStart: counter?.windowStart ?? null,
        };
      });
    });
  }

  async consumeQuota(workspaceId: string, resourceKey: string, amount: number, userId: string) {
    if (!RESOURCE_ENTITLEMENTS[resourceKey]) return null;
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      return this.consumeQuotaWithManager(manager, workspaceId, resourceKey, amount, userId);
    });
  }

  private async seedWorkspaceRoles(manager: EntityManager, workspaceId: string) {
    await seedWorkspaceRoles(manager, workspaceId);
  }

  async listSupportTickets(workspaceId: string, userId: string, status?: SupportTicketStatus) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      return manager.query(
        `SELECT st.id, st.key, st.subject, st.status, st.priority,
                st.requester_id as "requesterId", st.assignee_id as "assigneeId",
                assignee.email as "assigneeEmail", st.closed_at as "closedAt", st.created_at as "createdAt"
         FROM support_tickets st
         LEFT JOIN users assignee ON assignee.id = st.assignee_id
         WHERE st.workspace_id = $1 AND ($2::text IS NULL OR st.status::text = $2)
         ORDER BY st.created_at DESC`,
        [workspaceId, status ?? null],
      );
    });
  }

  async createSupportTicket(workspaceId: string, dto: CreateSupportTicketDto, userId: string) {
    try {
      return await withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
        const tickets = manager.getRepository(SupportTicket);
        const ticket = await tickets.save(tickets.create({
          workspaceId,
          key: dto.key,
          subject: dto.subject,
          priority: dto.priority ?? SupportTicketPriority.NORMAL,
          status: SupportTicketStatus.OPEN,
          requesterId: userId,
          assigneeId: null,
          metadata: dto.metadata ?? {},
          closedAt: null,
        }));
        await this.audit(manager, workspaceId, userId, 'tenant.support_ticket.created', 'support_ticket', ticket.id, { key: ticket.key });
        await this.emitOutbox(manager, workspaceId, 'tenant.support_ticket.created', 'support_ticket', ticket.id, {
          workspaceId,
          ticketId: ticket.id,
          key: ticket.key,
        });
        return ticket;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Support ticket key already exists');
      throw error;
    }
  }

  async getSupportTicket(workspaceId: string, ticketId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const ticket = await manager.getRepository(SupportTicket).findOne({ where: { id: ticketId, workspaceId } });
      if (!ticket) throw new NotFoundException('Support ticket not found');
      const messages = await manager.query(
        `SELECT sm.id, sm.body, sm.internal, sm.author_id as "authorId", author.email as "authorEmail", sm.created_at as "createdAt"
         FROM support_ticket_messages sm
         LEFT JOIN users author ON author.id = sm.author_id
         WHERE sm.workspace_id = $1 AND sm.ticket_id = $2
         ORDER BY sm.created_at ASC`,
        [workspaceId, ticketId],
      );
      return { ...ticket, messages };
    });
  }

  async addSupportMessage(workspaceId: string, ticketId: string, dto: AddSupportMessageDto, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const tickets = manager.getRepository(SupportTicket);
      const ticket = await tickets.findOne({ where: { id: ticketId, workspaceId } });
      if (!ticket) throw new NotFoundException('Support ticket not found');
      if (ticket.status === SupportTicketStatus.CLOSED) throw new ConflictException('Closed support tickets cannot receive messages');
      const messages = manager.getRepository(SupportTicketMessage);
      const message = await messages.save(messages.create({
        workspaceId,
        ticketId,
        authorId: userId,
        body: dto.body,
        internal: dto.internal ?? false,
      }));
      await this.audit(manager, workspaceId, userId, 'tenant.support_ticket.message_added', 'support_ticket', ticketId, {
        internal: message.internal,
      });
      await this.emitOutbox(manager, workspaceId, 'tenant.support_ticket.message_added', 'support_ticket', ticketId, {
        workspaceId,
        ticketId,
        messageId: message.id,
      });
      return message;
    });
  }

  async updateSupportTicket(workspaceId: string, ticketId: string, dto: UpdateSupportTicketDto, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const tickets = manager.getRepository(SupportTicket);
      const ticket = await tickets.findOne({ where: { id: ticketId, workspaceId } });
      if (!ticket) throw new NotFoundException('Support ticket not found');
      const previousStatus = ticket.status;
      if (dto.status !== undefined) {
        ticket.status = dto.status;
        ticket.closedAt = dto.status === SupportTicketStatus.RESOLVED || dto.status === SupportTicketStatus.CLOSED ? new Date() : null;
      }
      if (dto.assigneeId !== undefined) {
        const rows: Array<{ id: string }> = await manager.query(
          `SELECT 1 as id FROM workspace_members WHERE workspace_id = $1 AND user_id = $2 AND status = 'active'`,
          [workspaceId, dto.assigneeId],
        );
        if (rows.length === 0) throw new NotFoundException('Assignee is not an active workspace member');
        ticket.assigneeId = dto.assigneeId;
      }
      const saved = await tickets.save(ticket);
      await this.audit(manager, workspaceId, userId, 'tenant.support_ticket.updated', 'support_ticket', ticketId, {
        status: dto.status,
        assigneeId: dto.assigneeId,
      });
      if (dto.status !== undefined && dto.status !== previousStatus) {
        await this.emitOutbox(manager, workspaceId, 'tenant.support_ticket.status_changed', 'support_ticket', ticketId, {
          workspaceId,
          ticketId,
          status: saved.status,
        });
      }
      return saved;
    });
  }

  private async findActiveSubscription(manager: EntityManager, workspaceId: string) {
    const subscriptions = await manager.getRepository(WorkspaceSubscription).find({
      where: { workspaceId },
      order: { createdAt: 'DESC' },
    });
    return subscriptions.find((row) => row.status === WorkspaceSubscriptionStatus.ACTIVE || row.status === WorkspaceSubscriptionStatus.TRIALING) ?? null;
  }

  private async getEntitlement(manager: EntityManager, workspaceId: string, key: string) {
    const rows: Array<{ value: string }> = await manager.query(
      `SELECT e.value::text AS value
       FROM workspace_subscriptions s
       JOIN plan_entitlements e ON e.plan_id = s.plan_id
       WHERE s.workspace_id = $1 AND s.status IN ('active','trialing') AND e.key = $2
       ORDER BY s.created_at DESC
       LIMIT 1`,
      [workspaceId, key],
    );
    const value = Number(rows[0]?.value);
    return Number.isFinite(value) && value >= 0 ? value : null;
  }

  private async enforceMemberLimit(manager: EntityManager, workspaceId: string) {
    const limit = await this.getEntitlement(manager, workspaceId, 'max_members');
    if (limit === null) return;
    const rows: Array<{ count: number }> = await manager.query(
      `SELECT count(*)::int AS count FROM workspace_members WHERE workspace_id = $1 AND status = 'active'`,
      [workspaceId],
    );
    if (rows[0].count >= Math.floor(limit)) throw rateLimitError('Member quota exceeded');
  }

  private quotaWindowStart(resourceKey: string) {
    const now = new Date();
    if (resourceKey === 'api.requests') return new Date(Math.floor(now.getTime() / 60_000) * 60_000);
    if (resourceKey === 'agent.runs') return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    return new Date(0);
  }

  private async consumeQuotaWithManager(
    manager: EntityManager,
    workspaceId: string,
    resourceKey: string,
    amount: number,
    userId: string,
  ) {
    const entitlementKey = RESOURCE_ENTITLEMENTS[resourceKey];
    if (!entitlementKey) return null;
    const entitlementValue = await this.getEntitlement(manager, workspaceId, entitlementKey);
    if (entitlementValue === null) return null;
    const limit = Math.floor(entitlementValue);
    if (limit <= 0) throw rateLimitError(`${resourceKey} quota exceeded`);
    const windowStart = this.quotaWindowStart(resourceKey);
    const counters = manager.getRepository(WorkspaceQuotaCounter);
    let counter = await counters.findOne({ where: { workspaceId, resourceKey, windowStart } });
    if (!counter) {
      try {
        counter = await counters.save(counters.create({
          workspaceId,
          resourceKey,
          windowStart,
          used: 0,
          limitValue: limit,
          metadata: { actorId: userId },
        }));
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        counter = await counters.findOne({ where: { workspaceId, resourceKey, windowStart } });
      }
    }
    if (!counter) throw rateLimitError(`${resourceKey} quota exceeded`);
    if (counter.limitValue !== limit) {
      counter.limitValue = limit;
      await counters.save(counter);
    }
    const result: unknown = await manager.query(
      `UPDATE workspace_quota_counters
       SET used = used + $3, updated_at = now()
       WHERE workspace_id = $1 AND resource_key = $2 AND window_start = $4 AND used + $3 <= limit_value
       RETURNING used, limit_value AS "limitValue"`,
      [workspaceId, resourceKey, amount, windowStart],
    );
    const rows = (Array.isArray(result) && Array.isArray(result[0]) ? result[0] : result) as Array<{ used: number; limitValue: number }>;
    if (rows.length === 0) throw rateLimitError(`${resourceKey} quota exceeded`);
    return rows[0];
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

  private async emitOutbox(
    manager: EntityManager,
    workspaceId: string,
    eventType: string,
    aggregateType: string,
    aggregateId: string,
    payload: Record<string, unknown>,
  ) {
    await manager.getRepository(OutboxEvent).insert({
      workspaceId,
      eventType,
      aggregateType,
      aggregateId,
      payload: payload as any,
      publishedAt: null,
      processedAt: null,
      attempts: 0,
      lastError: null,
      deadLetteredAt: null,
      deadLetterReason: null,
      createdAt: new Date(),
    });
  }
}

function rateLimitError(message: string): HttpException {
  return new HttpException(message, HttpStatus.TOO_MANY_REQUESTS);
}

function rolloutToBasisPoints(value: string): number {
  const match = /^(0(?:\.(\d{1,4}))?|1(?:\.0{1,4})?)$/.exec(value);
  if (!match) throw new BadRequestException('Invalid rollout value');
  const whole = value.startsWith('1') ? 1 : 0;
  return whole * 10_000 + Number((match[2] ?? '').padEnd(4, '0'));
}

function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const code = (error.driverError as { code?: string } | undefined)?.code;
  return code === '23505';
}
