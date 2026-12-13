import { CanActivate, ExecutionContext, Injectable, NotFoundException } from '@nestjs/common';
import { getApiEnv } from '../../config/env';

@Injectable()
export class AgentRegistryEnabledGuard implements CanActivate {
  canActivate(_context: ExecutionContext): boolean {
    if (!getApiEnv().agentsEnabled) throw new NotFoundException('Agent registry is disabled');
    return true;
  }
}
