import { Module } from '@nestjs/common';
import { KeywordClusterController } from './keyword-cluster.controller';
import { KeywordClusterService } from './keyword-cluster.service';
@Module({ controllers: [KeywordClusterController], providers: [KeywordClusterService] })
export class KeywordClusterModule {}
