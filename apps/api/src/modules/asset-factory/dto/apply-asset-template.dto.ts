import { IsUUID } from 'class-validator';

export class ApplyAssetTemplateDto {
  @IsUUID() templateId!: string;
}
