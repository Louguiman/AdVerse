import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('sponsorship_creatives')
export class SponsorshipCreative extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'campaign_id', type: 'uuid' }) campaignId!: string;
  @Column({ name: 'placement_id', type: 'uuid', nullable: true }) placementId!: string | null;
  @Column({ name: 'name', type: 'varchar' }) name!: string;
  @Column({ name: 'asset_url', type: 'varchar' }) assetUrl!: string;
  @Column({ name: 'format', type: 'varchar' }) format!: string;
  @Column({ name: 'status', type: 'varchar' }) status!: string;
  @Column({ name: 'metadata', type: 'jsonb' }) metadata!: Record<string, unknown>;
}
