import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { SignalService } from './signal.service';
import { CreateSignalSourceDto } from './dto/create-signal-source.dto';
import { CreateSignalDto } from './dto/create-signal.dto';
import { ConvertSignalDto } from './dto/convert-signal.dto';
import { CollectSourceDto } from './dto/collect-source.dto';
import { ArchiveSignalDto } from './dto/archive-signal.dto';
import { IntelligenceService } from '../intelligence/intelligence.service';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller()
export class SignalController {
  constructor(private readonly signals: SignalService, private readonly intelligence: IntelligenceService) {}

  @Get('signal-sources')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  listSources(@WorkspaceId() ws: string) { return this.signals.listSources(ws); }

  @Post('signal-sources')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  createSource(@WorkspaceId() ws: string, @Body() dto: CreateSignalSourceDto) { return this.signals.createSource(ws, dto); }

  @Post('signal-sources/:id/collect')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  collectSource(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CollectSourceDto) {
    return this.intelligence.requestCollection(ws, { ...dto, sourceId: id }, user.userId);
  }

  @Get('signals')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  list(@WorkspaceId() ws: string) { return this.signals.list(ws); }

  @Post('signals')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  create(@WorkspaceId() ws: string, @Body() dto: CreateSignalDto) { return this.signals.create(ws, dto); }

  @Get('signals/:id')
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  get(@WorkspaceId() ws: string, @Param('id') id: string) { return this.signals.get(ws, id); }

  @Post('signals/:id/convert')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  convert(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ConvertSignalDto) {
    return this.signals.convert(ws, id, dto, user.userId);
  }

  @Post('signals/:id/archive')
  @RequirePermissions(PERMISSIONS.OPPORTUNITIES_MANAGE)
  archive(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ArchiveSignalDto) {
    return this.signals.archive(ws, id, dto.reason, user.userId);
  }
}
