import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('agent_run_evidence')
@Index('uq_agent_run_evidence_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_agent_run_evidence_run', ['workspaceId', 'runId'])
export class AgentRunEvidence extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'run_id', type: 'uuid' }) runId!: string;
  @Column({ name: 'step_id', type: 'uuid', nullable: true }) stepId!: string | null;
  @Column({ name: 'evidence_type', type: 'varchar', length: 80 }) evidenceType!: string;
  @Column({ name: 'ref_type', type: 'varchar', length: 80, nullable: true }) refType!: string | null;
  @Column({ name: 'ref_id', type: 'uuid', nullable: true }) refId!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) payload!: Record<string, unknown>;
}
