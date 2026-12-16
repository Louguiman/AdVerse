import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { MonetizationEventStatus } from '../../enums/database.enums';

@Entity('monetization_events')
@Index('uq_monetization_events_provider_event', ['workspaceId', 'providerKey', 'providerEventId'], { unique: true })
@Index('idx_monetization_events_workspace_status', ['workspaceId', 'status', 'receivedAt'])
export class MonetizationEvent extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'provider_key', type: 'varchar', length: 80 }) providerKey!: string;
  @Column({ name: 'provider_account_id', type: 'uuid', nullable: true }) providerAccountId!: string | null;
  @Column({ name: 'provider_event_id', type: 'varchar', length: 180 }) providerEventId!: string;
  @Column({ name: 'event_type', type: 'varchar', length: 120 }) eventType!: string;
  @Column({ type: 'enum', enum: MonetizationEventStatus, enumName: 'monetization_event_status_enum', default: MonetizationEventStatus.RECEIVED }) status!: MonetizationEventStatus;
  @Column({ name: 'signature_valid', type: 'boolean', nullable: true }) signatureValid!: boolean | null;
  @Column({ name: 'raw_payload', type: 'jsonb', default: () => "'{}'::jsonb" }) rawPayload!: Record<string, unknown>;
  @Column({ name: 'normalized_payload', type: 'jsonb', default: () => "'{}'::jsonb" }) normalizedPayload!: Record<string, unknown>;
  @Column({ name: 'error_message', type: 'text', nullable: true }) errorMessage!: string | null;
  @Column({ name: 'received_at', type: 'timestamptz', default: () => 'now()' }) receivedAt!: Date;
  @Column({ name: 'processed_at', type: 'timestamptz', nullable: true }) processedAt!: Date | null;
}
