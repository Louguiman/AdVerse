import { IsUUID } from 'class-validator';
export class RollbackAssetDto {
  @IsUUID()
  publicationId!: string;
}
