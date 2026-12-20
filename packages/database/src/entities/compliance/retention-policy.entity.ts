import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { RetentionAction, RetentionPolicyStatus } from '../../enums/database.enums';

@Entity('retention_policies')
@Index('uq_retention_policies_workspace_resource', ['workspaceId', 'resourceType'], { unique: true })
export class RetentionPolicy extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'resource_type', type: 'varchar', length: 80 }) resourceType!: string;
  @Column({ name: 'retention_days', type: 'integer' }) retentionDays!: number;
  @Column({ type: 'enum', enum: RetentionAction, enumName: 'retention_action_enum', default: RetentionAction.DELETE }) action!: RetentionAction;
  @Column({ type: 'enum', enum: RetentionPolicyStatus, enumName: 'retention_policy_status_enum', default: RetentionPolicyStatus.ACTIVE }) status!: RetentionPolicyStatus;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
