import { IsArray, IsISO8601, IsInt, IsObject, IsOptional, IsString, MaxLength, Min } from 'class-validator';
export class CreateCompetitorObservationDto {
  @IsString() @MaxLength(255) competitor!: string;
  @IsOptional() @IsString() competitorUrl?: string;
  @IsOptional() @IsString() @MaxLength(50) competitorType?: string;
  @IsOptional() @IsString() pageUrl?: string;
  @IsOptional() @IsString() estimatedTraffic?: string;
  @IsOptional() @IsInt() @Min(0) contentDepthScore?: number;
  @IsOptional() @IsArray() observedFeatures?: string[];
  @IsISO8601() observedAt!: string;
  @IsOptional() @IsObject() metrics?: Record<string, unknown>;
}
