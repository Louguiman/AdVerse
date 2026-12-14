import { Module } from '@nestjs/common';
import { AgentMemoryController } from './agent-memory.controller';
import { AgentMemoryService } from './agent-memory.service';

@Module({ controllers: [AgentMemoryController], providers: [AgentMemoryService] })
export class AgentMemoryModule {}
