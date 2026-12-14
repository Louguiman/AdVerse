import { Module } from '@nestjs/common';
import { AgentRegistryController } from './agent-registry.controller';
import { AgentRunsController } from './agent-runs.controller';
import { AgentRegistryService } from './agent-registry.service';
import { AgentOpsModule } from '../agent-ops/agent-ops.module';

@Module({
  imports: [AgentOpsModule],
  controllers: [AgentRegistryController, AgentRunsController],
  providers: [AgentRegistryService],
})
export class AgentRegistryModule {}
