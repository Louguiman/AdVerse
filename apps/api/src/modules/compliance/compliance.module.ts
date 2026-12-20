import { Module } from '@nestjs/common';
import { ComplianceAccountController, ComplianceController } from './compliance.controller';
import { ComplianceService } from './compliance.service';

@Module({
  controllers: [ComplianceController, ComplianceAccountController],
  providers: [ComplianceService],
})
export class ComplianceModule {}
