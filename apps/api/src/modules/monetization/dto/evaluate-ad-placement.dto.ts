import { IsBoolean, IsOptional } from 'class-validator';

export class EvaluateAdPlacementDto {
  @IsOptional()
  @IsBoolean()
  recordDecision?: boolean;
}
