import { Module } from '@nestjs/common';
import { OpportunityController } from './opportunity.controller';
import { OpportunityScoringConfigController } from './opportunity-scoring.controller';
import { OpportunityService } from './opportunity.service';
import { OpportunityScoringService } from './opportunity-scoring.service';
import { IntelligenceModule } from '../intelligence/intelligence.module';

@Module({ imports: [IntelligenceModule],
  controllers: [OpportunityController, OpportunityScoringConfigController],
  providers: [OpportunityService, OpportunityScoringService],
})
export class OpportunityModule {}
