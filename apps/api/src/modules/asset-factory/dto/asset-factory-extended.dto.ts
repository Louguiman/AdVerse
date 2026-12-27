import { IsEnum, IsInt, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export enum MediaProvider {
  OBJECT = 'object',
  SIGNED_URL = 'signed-url',
}

export class RegisterAssetMediaDto {
  @IsString() @MaxLength(120) key!: string;
  @IsEnum(MediaProvider) provider!: MediaProvider;
  @IsString() @MaxLength(120) mimeType!: string;
  @IsInt() @Min(0) @Max(52428800) byteSize!: number;
  @IsOptional() @IsString() objectKey?: string;
  @IsOptional() @IsString() cdnUrl?: string;
  @IsOptional() @IsInt() @Min(1) width?: number;
  @IsOptional() @IsInt() @Min(1) height?: number;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class CreateAssetSeoRecordDto {
  @IsUUID() pageId!: string;
  @IsOptional() @IsString() @MaxLength(200) title?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() canonicalUrl?: string;
  @IsOptional() @IsString() @MaxLength(80) robots?: string;
  @IsOptional() @IsObject() structuredData?: Record<string, unknown>;
}

export class RecordAssetQualityCheckDto {
  @IsString() @MaxLength(80) checkKey!: string;
  @IsString() @MaxLength(40) category!: string;
  @IsEnum(['pass', 'fail', 'warning']) status!: 'pass' | 'fail' | 'warning';
  @IsEnum(['blocking', 'warning', 'info']) severity!: 'blocking' | 'warning' | 'info';
  @IsOptional() @IsString() message?: string;
  @IsOptional() @IsObject() details?: Record<string, unknown>;
}

export class UpdateDeploymentHealthDto {
  @IsEnum(['healthy', 'degraded', 'unhealthy']) healthStatus!: 'healthy' | 'degraded' | 'unhealthy';
  @IsOptional() @IsEnum(['succeeded', 'failed', 'deploying']) status?: 'succeeded' | 'failed' | 'deploying';
  @IsOptional() @IsString() errorMessage?: string;
}
