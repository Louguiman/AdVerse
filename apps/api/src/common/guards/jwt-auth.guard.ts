import { ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { DataSource } from 'typeorm';
import type { Request } from 'express';
import { extractApiKey, hashApiKey, type ApiKeyPrincipal } from '../auth/api-key';

interface ApiKeyRow {
  id: string;
  workspace_id: string;
  created_by: string | null;
  scopes: unknown;
}

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly dataSource: DataSource) {
    super();
  }

  canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { user?: unknown; apiKey?: ApiKeyPrincipal }>();
    const token = extractApiKey(request);
    if (token) return this.authenticateApiKey(token, request);
    const result = super.canActivate(context);
    if (typeof result === 'boolean') return Promise.resolve(result);
    if (result instanceof Promise) return result;
    return new Promise<boolean>((resolve, reject) => result.subscribe({ next: resolve, error: reject }));
  }

  private async authenticateApiKey(token: string, request: Request & { user?: unknown; apiKey?: ApiKeyPrincipal }): Promise<boolean> {
    const keyHash = hashApiKey(token);
    const row = await this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.api_key_hash', $1, true)`, [keyHash]);
      const rows: ApiKeyRow[] = await manager.query(
        `SELECT id, workspace_id, created_by, scopes
         FROM api_keys
         WHERE key_hash = $1 AND status = 'active' AND (expires_at IS NULL OR expires_at > now())
         LIMIT 1`,
        [keyHash],
      );
      const found = rows[0];
      if (!found) return null;
      await manager.query(`SELECT set_config('app.workspace_id', $1, true)`, [found.workspace_id]);
      await manager.query(`UPDATE api_keys SET last_used_at = now() WHERE id = $1`, [found.id]);
      return found;
    });
    if (!row) throw new UnauthorizedException('Invalid API key');
    const scopes = Array.isArray(row.scopes) ? row.scopes.filter((scope): scope is string => typeof scope === 'string') : [];
    request.user = { userId: row.created_by ?? row.id, email: '', workspaceId: row.workspace_id, role: 'api_key' };
    request.apiKey = { id: row.id, workspaceId: row.workspace_id, scopes };
    return true;
  }
}
