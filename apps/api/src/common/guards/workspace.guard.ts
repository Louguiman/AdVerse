import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { ApiKeyPrincipal } from '../auth/api-key';

export interface WorkspaceRequestUser {
  userId: string;
  email: string;
  workspaceId?: string;
  role?: string;
}

@Injectable()
export class WorkspaceGuard implements CanActivate {
  constructor(private readonly dataSource: DataSource) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const user = req.user as WorkspaceRequestUser | undefined;
    if (!user?.userId) throw new UnauthorizedException();

    const headerWorkspaceId = (req.headers['x-workspace-id'] as string | undefined)?.trim();
    const apiKey = (req as { apiKey?: ApiKeyPrincipal }).apiKey;
    if (apiKey) {
      if (headerWorkspaceId && headerWorkspaceId !== apiKey.workspaceId) {
        throw new ForbiddenException('Workspace context mismatch');
      }
      req.workspaceId = apiKey.workspaceId;
      req.workspaceRole = 'api_key';
      req.workspacePermissions = apiKey.scopes;
      return true;
    }
    const tokenWorkspaceId = user.workspaceId?.trim();
    if (headerWorkspaceId && tokenWorkspaceId && headerWorkspaceId !== tokenWorkspaceId) {
      throw new ForbiddenException('Workspace context mismatch');
    }
    const workspaceId = tokenWorkspaceId || headerWorkspaceId;
    if (!workspaceId) {
      throw new ForbiddenException('Workspace context required (call /auth/switch-workspace or send x-workspace-id)');
    }

    const rows: Array<{ role_key: string; permissions: unknown }> = await this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.user_id', $1, true)`, [user.userId]);
      await manager.query(`SELECT set_config('app.workspace_id', $1, true)`, [workspaceId]);
      return manager.query(
        `SELECT r.key as role_key, r.permissions as permissions
         FROM workspace_members wm
         JOIN workspace_roles r ON r.id = wm.role_id AND r.workspace_id = wm.workspace_id
         WHERE wm.workspace_id = $1 AND wm.user_id = $2 AND wm.status = 'active'
         LIMIT 1`,
        [workspaceId, user.userId],
      );
    });

    const membership = rows[0];
    if (!membership) throw new ForbiddenException('Workspace access denied');

    req.workspaceId = workspaceId;
    req.workspaceRole = membership.role_key;
    req.workspacePermissions = Array.isArray(membership.permissions) ? membership.permissions : [];
    return true;
  }
}
