import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AnalyticsEventStatus } from '../../enums/database.enums';

@Entity('analytics_event_envelopes')
@Index('uq_analytics_events_workspace_event', ['workspaceId', 'eventId'], { unique: true })
@Index('uq_analytics_events_workspace_stream_dedupe', ['workspaceId', 'streamId', 'dedupeKey'], { unique: true })
@Index('idx_analytics_events_stream_status', ['workspaceId', 'streamId', 'status', 'occurredAt'])
@Index('idx_analytics_events_asset', ['workspaceId', 'assetId', 'occurredAt'])
export class AnalyticsEventEnvelope extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'event_id', type: 'varchar', length: 180 }) eventId!: string;
  @Column({ name: 'source_id', type: 'uuid', nullable: true }) sourceId!: string | null;
  @Column({ name: 'stream_id', type: 'uuid', nullable: true }) streamId!: string | null;
  @Column({ name: 'schema_id', type: 'uuid', nullable: true }) schemaId!: string | null;
  @Column({ name: 'asset_id', type: 'uuid', nullable: true }) assetId!: string | null;
  @Column({ name: 'dedupe_key', type: 'varchar', length: 180 }) dedupeKey!: string;
  @Column({ name: 'occurred_at', type: 'timestamptz', default: () => 'now()' }) occurredAt!: Date;
  @Column({ name: 'received_at', type: 'timestamptz', default: () => 'now()' }) receivedAt!: Date;
  @Column({ name: 'consent_required', type: 'boolean', default: true }) consentRequired!: boolean;
  @Column({ name: 'consent_granted', type: 'boolean', default: false }) consentGranted!: boolean;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) payload!: Record<string, unknown>;
  @Column({ name: 'normalized_payload', type: 'jsonb', default: () => "'{}'::jsonb" }) normalizedPayload!: Record<string, unknown>;
  @Column({ type: 'enum', enum: AnalyticsEventStatus, enumName: 'analytics_event_status_enum', default: AnalyticsEventStatus.RECEIVED }) status!: AnalyticsEventStatus;
  @Column({ name: 'error_message', type: 'text', nullable: true }) errorMessage!: string | null;
  @Column({ name: 'processed_at', type: 'timestamptz', nullable: true }) processedAt!: Date | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
