import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { WorkspaceSubscriptionStatus } from '../../enums/database.enums';

@Entity('workspace_subscriptions')
@Index('uq_workspace_subscriptions_workspace_plan', ['workspaceId', 'planId'], { unique: true })
export class WorkspaceSubscription extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'plan_id', type: 'uuid' }) planId!: string;
  @Column({ type: 'enum', enum: WorkspaceSubscriptionStatus, enumName: 'workspace_subscription_status_enum', default: WorkspaceSubscriptionStatus.ACTIVE }) status!: WorkspaceSubscriptionStatus;
  @Column({ name: 'started_at', type: 'timestamptz', default: () => 'now()' }) startedAt!: Date;
  @Column({ name: 'current_period_end', type: 'timestamptz', nullable: true }) currentPeriodEnd!: Date | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
