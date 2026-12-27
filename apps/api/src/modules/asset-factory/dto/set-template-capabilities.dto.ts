import { IsArray, IsBoolean, IsObject, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class CapabilityToggleDto {
  @IsString() @MaxLength(80) key!: string;
  @IsBoolean() enabled!: boolean;
  @IsOptional() @IsObject() config?: Record<string, unknown>;
}

export class SetTemplateCapabilitiesDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => CapabilityToggleDto)
  capabilities!: CapabilityToggleDto[];
}
