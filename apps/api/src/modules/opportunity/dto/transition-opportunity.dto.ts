import { IsEnum } from 'class-validator';
import { OpportunityStatus } from '@adverse/database';
export class TransitionOpportunityDto { @IsEnum(OpportunityStatus) status!: OpportunityStatus; }
