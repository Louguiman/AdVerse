import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('lead_events')
export class LeadEvent extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'recipient_id', type: 'uuid' }) recipientId!: string;
  @Column({ name: 'event_type', type: 'varchar' }) eventType!: string;
  @Column({ name: 'source_url', type: 'varchar', nullable: true }) sourceUrl!: string | null;
  @Column({ name: 'campaign_ref', type: 'varchar', nullable: true }) campaignRef!: string | null;
  @Column({ name: 'payload', type: 'jsonb' }) payload!: Record<string, unknown>;
  @Column({ name: 'occurred_at', type: 'timestamptz' }) occurredAt!: Date;
  @Column({ name: 'status', type: 'varchar' }) status!: string;
  @Column({ name: 'validation_errors', type: 'jsonb' }) validationErrors!: string[];
  @Column({ name: 'retention_until', type: 'timestamptz' }) retentionUntil!: Date;
  @Column({ name: 'metadata', type: 'jsonb' }) metadata!: Record<string, unknown>;
}
