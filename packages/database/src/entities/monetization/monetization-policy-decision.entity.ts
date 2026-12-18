import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { MonetizationPolicyDecisionStatus } from '../../enums/database.enums';

@Entity('monetization_policy_decisions')
@Index('uq_monetization_policy_decisions_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('uq_monetization_policy_decisions_scope', ['workspaceId', 'subjectType', 'subjectId', 'policyKey'], { unique: true })
@Index('idx_monetization_policy_decisions_workspace_status', ['workspaceId', 'status', 'evaluatedAt'])
export class MonetizationPolicyDecision extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'subject_type', type: 'varchar', length: 60 }) subjectType!: string;
  @Column({ name: 'subject_id', type: 'uuid' }) subjectId!: string;
  @Column({ name: 'policy_key', type: 'varchar', length: 80 }) policyKey!: string;
  @Column({ type: 'enum', enum: MonetizationPolicyDecisionStatus, enumName: 'monetization_policy_decision_status_enum', default: MonetizationPolicyDecisionStatus.UNKNOWN }) status!: MonetizationPolicyDecisionStatus;
  @Column({ type: 'varchar', length: 500, nullable: true }) reason!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) evidence!: Record<string, unknown>;
  @Column({ type: 'integer', default: 1 }) version!: number;
  @Column({ name: 'evaluated_at', type: 'timestamptz' }) evaluatedAt!: Date;
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true }) expiresAt!: Date | null;
  @Column({ name: 'decided_by', type: 'uuid', nullable: true }) decidedBy!: string | null;
  @Column({ name: 'recorded_event_id', type: 'uuid', nullable: true }) recordedEventId!: string | null;
  @Column({ name: 'applied_at', type: 'timestamptz', nullable: true }) appliedAt!: Date | null;
}
