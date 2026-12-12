import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { PortfolioService } from './portfolio.service';
import { CreatePortfolioDto } from './dto/create-portfolio.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('portfolios')
export class PortfolioController {
  constructor(private readonly portfolios: PortfolioService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.WORKSPACE_READ)
  list(@WorkspaceId() workspaceId: string) {
    return this.portfolios.list(workspaceId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PORTFOLIOS_MANAGE)
  create(@WorkspaceId() workspaceId: string, @Body() dto: CreatePortfolioDto) {
    return this.portfolios.create(workspaceId, dto);
  }
}
