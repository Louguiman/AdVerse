import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { ComplianceService } from './compliance.service';
import { UpsertRetentionPolicyDto } from './dto/upsert-retention-policy.dto';
import { ExportAuditLogDto } from './dto/export-audit-log.dto';
import { ApplyRetentionPolicyDto } from './dto/apply-retention-policy.dto';
import { CreateDataExportDto } from './dto/create-data-export.dto';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('tenant/compliance')
export class ComplianceController {
  constructor(private readonly compliance: ComplianceService) {}

  @Get('retention')
  @RequirePermissions(PERMISSIONS.COMPLIANCE_READ)
  listRetention(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser) {
    return this.compliance.listRetention(ws, user.userId);
  }

  @Get('exports')
  @RequirePermissions(PERMISSIONS.COMPLIANCE_READ)
  listExports(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser) {
    return this.compliance.listExports(ws, user.userId);
  }

  @Post('exports')
  @RequirePermissions(PERMISSIONS.COMPLIANCE_MANAGE)
  createExport(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateDataExportDto) {
    return this.compliance.createExport(ws, dto, user.userId);
  }

  @Get('exports/:exportId')
  @RequirePermissions(PERMISSIONS.COMPLIANCE_READ)
  getExport(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('exportId', ParseUUIDPipe) exportId: string,
  ) {
    return this.compliance.getExport(ws, exportId, user.userId);
  }

  @Post('retention/apply')
  @RequirePermissions(PERMISSIONS.COMPLIANCE_MANAGE)
  applyRetention(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: ApplyRetentionPolicyDto) {
    return this.compliance.applyRetention(ws, dto, user.userId);
  }

  @Put('retention/:resourceType')
  @RequirePermissions(PERMISSIONS.COMPLIANCE_MANAGE)
  upsertRetention(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('resourceType') resourceType: string,
    @Body() dto: UpsertRetentionPolicyDto,
  ) {
    return this.compliance.upsertRetention(ws, resourceType, dto, user.userId);
  }

  @Get('audit-export')
  @RequirePermissions(PERMISSIONS.COMPLIANCE_READ)
  exportAuditLogs(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Query() dto: ExportAuditLogDto) {
    return this.compliance.exportAuditLogs(ws, user.userId, dto);
  }
}
