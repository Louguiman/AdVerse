import { Body, Controller, Get, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { resolvePagination, setPaginationHeaders } from '../../common/pagination/pagination';
import { AgentMemoryService } from './agent-memory.service';
import { AgentRegistryEnabledGuard } from '../../common/guards/agent-registry-enabled.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { CreateAgentMemoryItemDto } from './dto/create-agent-memory-item.dto';
import { CreateAgentMemoryVersionDto } from './dto/create-agent-memory-version.dto';
import { ListAgentMemoryAccessDto } from './dto/list-agent-memory-access.dto';
import { ListAgentMemoryDto } from './dto/list-agent-memory.dto';
import { QueryAgentMemoryDto } from './dto/query-agent-memory.dto';
import { SetAgentMemoryStatusDto } from './dto/set-agent-memory-status.dto';

@UseGuards(AgentRegistryEnabledGuard, JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('agent-memory')
export class AgentMemoryController {
  constructor(private readonly memory: AgentMemoryService) {}

  @Post('items')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  createItem(@WorkspaceId() workspaceId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAgentMemoryItemDto) {
    return this.memory.createItem(workspaceId, dto, user.userId);
  }

  @Get('items')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  async listItems(@WorkspaceId() workspaceId: string, @Query() query: ListAgentMemoryDto, @Res({ passthrough: true }) res: Response) {
    const pagination = resolvePagination(query, {
      allowedSort: { createdAt: 'createdAt', updatedAt: 'updatedAt', key: 'key' },
      defaultSort: 'createdAt',
    });
    const [rows, total] = await this.memory.listItems(workspaceId, query, pagination);
    setPaginationHeaders(res, total, pagination);
    return rows;
  }

  @Get('items/:itemId')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  getItem(@WorkspaceId() workspaceId: string, @Param('itemId') itemId: string) {
    return this.memory.getItem(workspaceId, itemId);
  }

  @Post('items/:itemId/versions')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  addVersion(@WorkspaceId() workspaceId: string, @Param('itemId') itemId: string, @CurrentUser() user: AuthUser, @Body() dto: CreateAgentMemoryVersionDto) {
    return this.memory.addVersion(workspaceId, itemId, dto, user.userId);
  }

  @Post('items/:itemId/status')
  @RequirePermissions(PERMISSIONS.AGENTS_MANAGE)
  setStatus(@WorkspaceId() workspaceId: string, @Param('itemId') itemId: string, @CurrentUser() user: AuthUser, @Body() dto: SetAgentMemoryStatusDto) {
    return this.memory.setStatus(workspaceId, itemId, dto.status, user.userId);
  }

  @Post('query')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  query(@WorkspaceId() workspaceId: string, @CurrentUser() user: AuthUser, @Body() dto: QueryAgentMemoryDto) {
    return this.memory.query(workspaceId, dto, user.userId);
  }

  @Get('access-logs')
  @RequirePermissions(PERMISSIONS.AGENTS_READ)
  listAccessLogs(@WorkspaceId() workspaceId: string, @Query() query: ListAgentMemoryAccessDto) {
    return this.memory.listAccessLogs(workspaceId, query);
  }
}
