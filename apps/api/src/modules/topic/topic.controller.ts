import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { TopicService } from './topic.service';
import { CreateTopicDto } from './dto/create-topic.dto';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('topics')
export class TopicController {
  constructor(private readonly topics: TopicService) {}
  @Get() @RequirePermissions(PERMISSIONS.WORKSPACE_READ) list(@WorkspaceId() ws: string) { return this.topics.list(ws); }
  @Post() @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE) create(@WorkspaceId() ws: string, @Body() dto: CreateTopicDto) { return this.topics.create(ws, dto); }
}
