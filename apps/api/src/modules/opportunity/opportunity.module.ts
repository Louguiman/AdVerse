import { Module } from '@nestjs/common';
import { OpportunityController } from './opportunity.controller';
import { OpportunityService } from './opportunity.service';
import { IntelligenceModule } from '../intelligence/intelligence.module';

@Module({ imports: [IntelligenceModule],
  controllers: [OpportunityController],
  providers: [OpportunityService],
})
export class OpportunityModule {}
