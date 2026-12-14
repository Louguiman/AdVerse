import { Module } from '@nestjs/common';
import { AgentOpsController } from './agent-ops.controller';
import { AgentOpsService } from './agent-ops.service';

@Module({
  controllers: [AgentOpsController],
  providers: [AgentOpsService],
  exports: [AgentOpsService],
})
export class AgentOpsModule {}
