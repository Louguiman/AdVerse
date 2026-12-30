import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('sponsorship_deliveries')
export class SponsorshipDelivery extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'placement_id', type: 'uuid' }) placementId!: string;
  @Column({ name: 'creative_id', type: 'uuid' }) creativeId!: string;
  @Column({ name: 'delivered_at', type: 'timestamptz' }) deliveredAt!: Date;
  @Column({ name: 'impressions', type: 'bigint' }) impressions!: string;
  @Column({ name: 'clicks', type: 'bigint' }) clicks!: string;
  @Column({ name: 'status', type: 'varchar' }) status!: string;
  @Column({ name: 'proof', type: 'jsonb' }) proof!: Record<string, unknown>;
  @Column({ name: 'metadata', type: 'jsonb' }) metadata!: Record<string, unknown>;
}
