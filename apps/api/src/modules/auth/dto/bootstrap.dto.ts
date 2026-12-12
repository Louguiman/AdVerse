import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class BootstrapDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;

  @IsString()
  @MaxLength(160)
  fullName!: string;

  @IsString()
  @MaxLength(120)
  workspaceName!: string;

  @IsString()
  @MaxLength(100)
  workspaceSlug!: string;
}
