import { ConflictException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { JwtService } from '@nestjs/jwt';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import {
  AuthIdentity,
  AuthSession,
  User,
  UserStatus,
  Workspace,
  WorkspaceMember,
  WorkspaceType,
  seedWorkspaceRoles,
} from '@adverse/database';
import { hashPassword, verifyPassword } from '../../common/auth/password';
import { metricsRegistry, type AuthFailureReason } from '../../common/metrics/metrics.registry';
import { generateRefreshToken, parseRefreshToken, refreshTtlMs, sha256 } from '../../common/auth/tokens';
import { BootstrapDto } from './dto/bootstrap.dto';
import { LoginDto } from './dto/login.dto';

type TokenPair = { accessToken: string; refreshToken: string; expiresIn: string };

@Injectable()
export class AuthService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly jwt: JwtService,
  ) {}

  async bootstrap(dto: BootstrapDto, ipAddress?: string | null, userAgent?: string | null) {
    const existing = await this.dataSource.getRepository(User).count();
    if (existing > 0) throw new ConflictException('Bootstrap already completed');

    return this.dataSource.transaction(async (manager) => {
      const users = manager.getRepository(User);
      const identities = manager.getRepository(AuthIdentity);
      const workspaces = manager.getRepository(Workspace);
      const members = manager.getRepository(WorkspaceMember);

      const user = await users.save(users.create({
        email: dto.email.toLowerCase(),
        fullName: dto.fullName,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      }));

      await identities.save(identities.create({
        userId: user.id,
        provider: 'password',
        providerSubject: user.email,
        passwordHash: hashPassword(dto.password),
        lastAuthenticatedAt: new Date(),
      }));

      const workspaceId = randomUUID();
      await manager.query(`SELECT set_config('app.workspace_id', $1, true)`, [workspaceId]);
      const workspace = await workspaces.save(workspaces.create({
        id: workspaceId,
        name: dto.workspaceName,
        slug: dto.workspaceSlug,
        type: WorkspaceType.INTERNAL,
      }));

      await seedWorkspaceRoles(manager, workspace.id);

      const roleRows: Array<{ id: string }> = await manager.query(
        `SELECT id FROM workspace_roles WHERE workspace_id = $1 AND key = 'owner' LIMIT 1`,
        [workspace.id],
      );
      const roleId = roleRows[0]?.id;
      if (!roleId) throw new Error('Owner role missing after seed');

      await members.save(members.create({
        workspaceId: workspace.id,
        userId: user.id,
        roleId,
      }));

      const tokens = await this.issueTokens(user.id, user.email, ipAddress, userAgent, manager);
      return {
        user: { id: user.id, email: user.email, fullName: user.fullName },
        workspace: { id: workspace.id, slug: workspace.slug },
        ...tokens,
      };
    });
  }

  async login(dto: LoginDto, ipAddress?: string | null, userAgent?: string | null) {
    const user = await this.dataSource.getRepository(User).findOne({ where: { email: dto.email.toLowerCase() } });
    if (!user || user.status !== UserStatus.ACTIVE) throw this.failAuth('invalid_credentials', 'Invalid credentials');

    const identity = await this.dataSource.getRepository(AuthIdentity).findOne({
      where: { userId: user.id, provider: 'password' },
    });
    if (!identity?.passwordHash || !verifyPassword(dto.password, identity.passwordHash)) {
      throw this.failAuth('invalid_credentials', 'Invalid credentials');
    }

    await this.dataSource.getRepository(AuthIdentity).update({ id: identity.id }, { lastAuthenticatedAt: new Date() });
    const tokens = await this.issueTokens(user.id, user.email, ipAddress, userAgent);
    return { ...tokens, user: { id: user.id, email: user.email, fullName: user.fullName } };
  }

  async refresh(refreshToken: string, ipAddress?: string | null, userAgent?: string | null) {
    const parsed = parseRefreshToken(refreshToken);
    if (!parsed) throw this.failAuth('invalid_refresh_token', 'Invalid refresh token');

    const tokenHash = sha256(refreshToken);
    const session = await this.dataSource.getRepository(AuthSession).findOne({ where: { tokenHash } });
    if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) {
      throw this.failAuth('invalid_refresh_token', 'Invalid refresh token');
    }

    const user = await this.dataSource.getRepository(User).findOne({ where: { id: session.userId } });
    if (!user || user.status !== UserStatus.ACTIVE) throw this.failAuth('invalid_refresh_token', 'Invalid refresh token');

    await this.dataSource.getRepository(AuthSession).update({ id: session.id, revokedAt: IsNull() }, { revokedAt: new Date() });
    const tokens = await this.issueTokens(user.id, user.email, ipAddress, userAgent);
    return { ...tokens, user: { id: user.id, email: user.email, fullName: user.fullName } };
  }

  async logout(refreshToken: string): Promise<{ success: true }> {
    const tokenHash = sha256(refreshToken);
    await this.dataSource.getRepository(AuthSession).update({ tokenHash, revokedAt: IsNull() }, { revokedAt: new Date() });
    return { success: true };
  }

  async me(userId: string) {
    const user = await this.dataSource.getRepository(User).findOne({ where: { id: userId } });
    if (!user) throw this.failAuth('missing_user');
    const memberships = await this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.user_id', $1, true)`, [userId]);
      return manager.query(
        `SELECT wm.workspace_id as "workspaceId", w.name as "workspaceName", w.slug as "workspaceSlug", r.key as "role"
         FROM workspace_members wm
         JOIN workspaces w ON w.id = wm.workspace_id
         JOIN workspace_roles r ON r.id = wm.role_id AND r.workspace_id = wm.workspace_id
         WHERE wm.user_id = $1 AND wm.status = 'active'
         ORDER BY w.created_at DESC`,
        [userId],
      );
    });
    return { user: { id: user.id, email: user.email, fullName: user.fullName }, memberships };
  }

  async switchWorkspace(userId: string, workspaceId: string) {
    const rows: Array<{ workspace_id: string; slug: string; name: string; role: string; permissions: unknown }> =
      await this.dataSource.transaction(async (manager) => {
        await manager.query(`SELECT set_config('app.user_id', $1, true)`, [userId]);
        await manager.query(`SELECT set_config('app.workspace_id', $1, true)`, [workspaceId]);
        return manager.query(
          `SELECT w.id as workspace_id, w.slug, w.name, r.key as role, r.permissions
           FROM workspace_members wm
           JOIN workspaces w ON w.id = wm.workspace_id
           JOIN workspace_roles r ON r.id = wm.role_id AND r.workspace_id = wm.workspace_id
           WHERE wm.user_id = $1 AND wm.workspace_id = $2 AND wm.status = 'active'
           LIMIT 1`,
          [userId, workspaceId],
        );
      });

    const m = rows[0];
    if (!m) throw new ForbiddenException('Workspace access denied');

    const user = await this.dataSource.getRepository(User).findOne({ where: { id: userId } });
    if (!user || user.status !== UserStatus.ACTIVE) throw this.failAuth('missing_user');

    const accessToken = await this.jwt.signAsync({ sub: user.id, email: user.email, workspaceId: m.workspace_id, role: m.role });
    return {
      accessToken,
      workspace: {
        id: m.workspace_id,
        slug: m.slug,
        name: m.name,
        role: m.role,
        permissions: m.permissions ?? [],
      },
    };
  }

  private failAuth(reason: AuthFailureReason, message?: string): UnauthorizedException {
    metricsRegistry.recordAuthFailure(reason);
    return new UnauthorizedException(message);
  }

  private async issueTokens(
    userId: string,
    email: string,
    ipAddress?: string | null,
    userAgent?: string | null,
    manager?: EntityManager,
  ): Promise<TokenPair> {
    const accessToken = await this.jwt.signAsync({ sub: userId, email });
    const refresh = generateRefreshToken();
    const expiresAt = new Date(Date.now() + refreshTtlMs());
    await (manager ?? this.dataSource.manager).getRepository(AuthSession).save({
      userId,
      tokenHash: refresh.tokenHash,
      expiresAt,
      ipAddress: ipAddress ?? null,
      userAgent: userAgent ?? null,
      revokedAt: null,
    });
    return { accessToken, refreshToken: refresh.token, expiresIn: process.env.JWT_ACCESS_TTL ?? '15m' };
  }
}
