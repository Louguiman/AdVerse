import { Module } from '@nestjs/common';
import { TenantService } from './tenant.service';
import { TenantOnboardingController } from './tenant-onboarding.controller';
import { TenantWorkspaceController } from './tenant-workspace.controller';

@Module({
  controllers: [TenantOnboardingController, TenantWorkspaceController],
  providers: [TenantService],
  exports: [TenantService],
})
export class TenantModule {}
