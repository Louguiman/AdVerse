import { Module } from '@nestjs/common';
import { BillingCatalogController } from './billing-catalog.controller';
import { BillingCatalogService } from './billing-catalog.service';

@Module({ controllers: [BillingCatalogController], providers: [BillingCatalogService] })
export class BillingCatalogModule {}
