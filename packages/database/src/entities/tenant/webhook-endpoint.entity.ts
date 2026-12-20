import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { WebhookEndpointStatus } from '../../enums/database.enums';

@Entity('webhook_endpoints')
@Index('uq_webhook_endpoints_workspace_name', ['workspaceId', 'name'], { unique: true })
@Index('idx_webhook_endpoints_workspace_status', ['workspaceId', 'status', 'createdAt'])
export class WebhookEndpoint extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ type: 'varchar', length: 120 }) name!: string;
  @Column({ type: 'varchar', length: 2048 }) url!: string;
  @Column({ name: 'secret_ref', type: 'varchar', length: 255 }) secretRef!: string;
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) events!: string[];
  @Column({ type: 'enum', enum: WebhookEndpointStatus, enumName: 'webhook_endpoint_status_enum', default: WebhookEndpointStatus.ACTIVE }) status!: WebhookEndpointStatus;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
