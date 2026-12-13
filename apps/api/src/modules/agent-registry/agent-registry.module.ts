import { Module } from '@nestjs/common';
import { AgentRegistryController } from './agent-registry.controller';
import { AgentRegistryService } from './agent-registry.service';
import { AgentRegistryFeatureGuard } from './agent-registry-feature.guard';

@Module({
  controllers: [AgentRegistryController],
  providers: [AgentRegistryService, AgentRegistryFeatureGuard],
})
export class AgentRegistryModule {}
