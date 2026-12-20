import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { DataDeletionStatus } from '../../enums/database.enums';

@Entity('data_deletion_requests')
@Index('idx_data_deletion_requests_workspace_status', ['workspaceId', 'status', 'createdAt'])
@Index('idx_data_deletion_requests_requester', ['requestedBy', 'createdAt'])
export class DataDeletionRequest extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid', nullable: true }) workspaceId!: string | null;
  @Column({ name: 'workspace_slug', type: 'varchar', length: 100 }) workspaceSlug!: string;
  @Column({ name: 'requested_by', type: 'uuid', nullable: true }) requestedBy!: string | null;
  @Column({ type: 'enum', enum: DataDeletionStatus, enumName: 'data_deletion_status_enum', default: DataDeletionStatus.REQUESTED }) status!: DataDeletionStatus;
  @Column({ type: 'text', nullable: true }) reason!: string | null;
  @Column({ name: 'approved_by', type: 'uuid', nullable: true }) approvedBy!: string | null;
  @Column({ name: 'approved_at', type: 'timestamptz', nullable: true }) approvedAt!: Date | null;
  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true }) completedAt!: Date | null;
  @Column({ type: 'jsonb', nullable: true }) result!: Record<string, unknown> | null;
  @Column({ name: 'error_message', type: 'text', nullable: true }) errorMessage!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
