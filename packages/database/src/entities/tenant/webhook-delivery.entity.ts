import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { WebhookDeliveryStatus } from '../../enums/database.enums';

@Entity('webhook_deliveries')
@Index('idx_webhook_deliveries_workspace_status', ['workspaceId', 'status', 'nextAttemptAt'])
@Index('idx_webhook_deliveries_endpoint', ['workspaceId', 'endpointId', 'createdAt'])
export class WebhookDelivery extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'endpoint_id', type: 'uuid' }) endpointId!: string;
  @Column({ name: 'event_type', type: 'varchar', length: 150 }) eventType!: string;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) payload!: Record<string, unknown>;
  @Column({ type: 'enum', enum: WebhookDeliveryStatus, enumName: 'webhook_delivery_status_enum', default: WebhookDeliveryStatus.PENDING }) status!: WebhookDeliveryStatus;
  @Column({ type: 'integer', default: 0 }) attempts!: number;
  @Column({ name: 'max_attempts', type: 'integer', default: 3 }) maxAttempts!: number;
  @Column({ name: 'next_attempt_at', type: 'timestamptz', default: () => 'now()' }) nextAttemptAt!: Date;
  @Column({ name: 'last_error', type: 'text', nullable: true }) lastError!: string | null;
  @Column({ name: 'response_status', type: 'integer', nullable: true }) responseStatus!: number | null;
  @Column({ name: 'delivered_at', type: 'timestamptz', nullable: true }) deliveredAt!: Date | null;
  @Column({ name: 'replay_of_id', type: 'uuid', nullable: true }) replayOfId!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
