import { IsIn } from 'class-validator';

export class SetAgentMemoryStatusDto {
  @IsIn(['active', 'archived']) status!: string;
}
