import { IsUUID } from 'class-validator';
export class AddClusterItemDto { @IsUUID() keywordId!: string; }
