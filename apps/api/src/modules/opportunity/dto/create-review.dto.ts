import { IsIn, IsObject, IsOptional, IsString, IsUUID } from 'class-validator';

export class CreateReviewDto {
  @IsString()
  @IsIn(['approved', 'rejected', 'under_review', 'needs_more_evidence'])
  decision!: string;

  @IsOptional()
  @IsString()
  rationale?: string;

  @IsOptional()
  @IsUUID()
  scoreSnapshotId?: string;

  @IsOptional()
  @IsObject()
  conditions?: Record<string, unknown>;
}
