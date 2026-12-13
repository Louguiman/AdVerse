import { CanActivate, Injectable, NotFoundException } from '@nestjs/common';

@Injectable()
export class AgentRegistryFeatureGuard implements CanActivate {
  canActivate(): boolean {
    const flag = process.env.AGENT_REGISTRY_ENABLED?.trim().toLowerCase();
    if (flag === 'false' || flag === '0' || flag === 'off') {
      throw new NotFoundException();
    }
    const nodeEnv = process.env.NODE_ENV ?? 'development';
    if (!flag && nodeEnv === 'production') {
      throw new NotFoundException();
    }
    return true;
  }
}
