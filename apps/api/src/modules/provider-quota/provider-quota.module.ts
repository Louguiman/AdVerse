import { Module } from '@nestjs/common';
import { ProviderQuotaConfigController } from './provider-quota-config.controller';
import { ProviderQuotaConfigService } from './provider-quota-config.service';

@Module({
  controllers: [ProviderQuotaConfigController],
  providers: [ProviderQuotaConfigService],
})
export class ProviderQuotaConfigModule {}
