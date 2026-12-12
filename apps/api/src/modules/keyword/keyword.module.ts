import { Module } from '@nestjs/common';
import { KeywordController } from './keyword.controller';
import { KeywordService } from './keyword.service';
import { IntelligenceModule } from '../intelligence/intelligence.module';
@Module({ imports:[IntelligenceModule], controllers: [KeywordController], providers: [KeywordService] })
export class KeywordModule {}
