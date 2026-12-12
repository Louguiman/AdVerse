import { Module } from '@nestjs/common';
import { AssetFactoryController } from './asset-factory.controller';
import { AssetFactoryService } from './asset-factory.service';

@Module({ controllers: [AssetFactoryController], providers: [AssetFactoryService] })
export class AssetFactoryModule {}
