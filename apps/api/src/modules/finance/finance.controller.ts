import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { FinanceService } from './finance.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { WorkspaceGuard } from '../../common/guards/workspace.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { WorkspaceId } from '../../common/decorators/workspace.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSIONS } from '../../common/authz/permissions';
import { CreateFinanceAccountDto } from './dto/create-finance-account.dto';
import { CreateFinanceTransactionDto } from './dto/create-finance-transaction.dto';
import { RecordFinanceRecognitionDto } from './dto/record-finance-recognition.dto';
import { CreateFinanceCostAllocationDto } from './dto/create-finance-cost-allocation.dto';
import { FinanceWindowDto } from './dto/finance-window.dto';

@UseGuards(JwtAuthGuard, WorkspaceGuard, PermissionsGuard)
@Controller('finance')
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get('accounts')
  @RequirePermissions(PERMISSIONS.FINANCE_READ)
  listAccounts(@WorkspaceId() ws: string) { return this.finance.listAccounts(ws); }

  @Post('accounts')
  @RequirePermissions(PERMISSIONS.FINANCE_MANAGE)
  createAccount(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateFinanceAccountDto) { return this.finance.createAccount(ws, dto, user.userId); }

  @Get('transactions')
  @RequirePermissions(PERMISSIONS.FINANCE_READ)
  listTransactions(@WorkspaceId() ws: string) { return this.finance.listTransactions(ws); }

  @Post('transactions')
  @RequirePermissions(PERMISSIONS.FINANCE_MANAGE)
  createTransaction(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateFinanceTransactionDto) { return this.finance.createTransaction(ws, dto, user.userId); }

  @Post('transactions/:transactionId/post')
  @RequirePermissions(PERMISSIONS.FINANCE_MANAGE)
  postTransaction(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('transactionId') transactionId: string) { return this.finance.postTransaction(ws, transactionId, user.userId); }

  @Get('entries')
  @RequirePermissions(PERMISSIONS.FINANCE_READ)
  listEntries(@WorkspaceId() ws: string, @Query('transactionId') transactionId?: string) { return this.finance.listEntries(ws, transactionId); }

  @Post('entries/:entryId/recognition')
  @RequirePermissions(PERMISSIONS.FINANCE_MANAGE)
  recordRecognition(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('entryId') entryId: string, @Body() dto: RecordFinanceRecognitionDto) { return this.finance.recordRecognition(ws, entryId, dto, user.userId); }

  @Get('cost-allocations')
  @RequirePermissions(PERMISSIONS.FINANCE_READ)
  listCostAllocations(@WorkspaceId() ws: string, @Query('key') key?: string) { return this.finance.listCostAllocations(ws, key); }

  @Post('cost-allocations')
  @RequirePermissions(PERMISSIONS.FINANCE_MANAGE)
  createCostAllocation(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Body() dto: CreateFinanceCostAllocationDto) { return this.finance.createCostAllocation(ws, dto, user.userId); }

  @Post('cost-allocations/:costAllocationId/approve')
  @RequirePermissions(PERMISSIONS.FINANCE_MANAGE)
  approveCostAllocation(@WorkspaceId() ws: string, @CurrentUser() user: AuthUser, @Param('costAllocationId') costAllocationId: string) { return this.finance.approveCostAllocation(ws, costAllocationId, user.userId); }

  @Get('profitability')
  @RequirePermissions(PERMISSIONS.FINANCE_READ)
  profitability(@WorkspaceId() ws: string, @Query() query: FinanceWindowDto) { return this.finance.profitability(ws, query); }
}
