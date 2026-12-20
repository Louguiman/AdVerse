import { Body, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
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
import { CreateDataDeletionDto, RejectDataDeletionDto } from './dto/create-data-deletion.dto';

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

  @Get('deletions')
  @RequirePermissions(PERMISSIONS.COMPLIANCE_READ)
  listDeletions(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser) {
    return this.compliance.listDeletions(ws, user.userId);
  }

  @Post('deletions')
  @RequirePermissions(PERMISSIONS.COMPLIANCE_MANAGE)
  createDeletion(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateDataDeletionDto) {
    return this.compliance.createDeletion(ws, dto, user.userId);
  }

  @Get('deletions/:deletionId')
  @RequirePermissions(PERMISSIONS.COMPLIANCE_READ)
  getDeletion(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('deletionId', ParseUUIDPipe) deletionId: string,
  ) {
    return this.compliance.getDeletion(ws, deletionId, user.userId);
  }

  @Post('deletions/:deletionId/approve')
  @RequirePermissions(PERMISSIONS.COMPLIANCE_MANAGE)
  approveDeletion(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Req() req: Request & { workspaceRole?: string },
    @Param('deletionId', ParseUUIDPipe) deletionId: string,
  ) {
    if (req.workspaceRole !== 'owner') throw new ForbiddenException('Only workspace owners can approve deletion');
    return this.compliance.approveDeletion(ws, deletionId, user.userId);
  }

  @Post('deletions/:deletionId/reject')
  @RequirePermissions(PERMISSIONS.COMPLIANCE_MANAGE)
  rejectDeletion(
    @WorkspaceId() ws: string,
    @CurrentUser() user: AuthUser,
    @Param('deletionId', ParseUUIDPipe) deletionId: string,
    @Body() dto: RejectDataDeletionDto,
  ) {
    return this.compliance.rejectDeletion(ws, deletionId, dto, user.userId);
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


@UseGuards(JwtAuthGuard)
@Controller('tenant/compliance')
export class ComplianceAccountController {
  constructor(private readonly compliance: ComplianceService) {}

  @Get('deletion-receipts')
  listDeletionReceipts(@CurrentUser() user: AuthUser) {
    return this.compliance.listMyDeletions(user.userId);
  }
}
