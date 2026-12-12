import { Module } from '@nestjs/common';
import { SignalController } from './signal.controller';
import { SignalService } from './signal.service';
import { IntelligenceModule } from '../intelligence/intelligence.module';

@Module({ imports: [IntelligenceModule], controllers: [SignalController], providers: [SignalService] })
export class SignalModule {}
