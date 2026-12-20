import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { TenantService } from '../../modules/tenant/tenant.service';

@Injectable()
export class TenantRateLimitGuard implements CanActivate {
  constructor(
    private readonly tenant: TenantService,
    private readonly jwt: JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const path = req.originalUrl ?? req.url;
    if (!path.startsWith('/api/v1/tenant/')) return true;

    const authorization = req.headers.authorization;
    if (typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) return true;

    let payload: { sub?: string; workspaceId?: string };
    try {
      payload = await this.jwt.verifyAsync<{ sub?: string; workspaceId?: string }>(authorization.slice(7));
    } catch {
      return true;
    }
    if (!payload.sub) return true;

    const headerWorkspaceId = req.headers['x-workspace-id'];
    const workspaceId = (typeof headerWorkspaceId === 'string' && headerWorkspaceId.trim()) || payload.workspaceId;
    if (!workspaceId) return true;

    await this.tenant.consumeQuota(workspaceId, 'api.requests', 1, payload.sub);
    return true;
  }
}
