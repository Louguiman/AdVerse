import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('sponsorship_placements')
export class SponsorshipPlacement extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'campaign_id', type: 'uuid' }) campaignId!: string;
  @Column({ name: 'asset_id', type: 'uuid', nullable: true }) assetId!: string | null;
  @Column({ name: 'name', type: 'varchar' }) name!: string;
  @Column({ name: 'slot_key', type: 'varchar' }) slotKey!: string;
  @Column({ name: 'format', type: 'varchar' }) format!: string;
  @Column({ name: 'rate_amount', type: 'numeric' }) rateAmount!: string;
  @Column({ name: 'currency', type: 'char' }) currency!: string;
  @Column({ name: 'status', type: 'varchar' }) status!: string;
  @Column({ name: 'metadata', type: 'jsonb' }) metadata!: Record<string, unknown>;
}
