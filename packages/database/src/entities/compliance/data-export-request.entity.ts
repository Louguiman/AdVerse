import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { DataExportStatus } from '../../enums/database.enums';

@Entity('data_export_requests')
@Index('idx_data_export_requests_workspace_status', ['workspaceId', 'status', 'createdAt'])
export class DataExportRequest extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'requested_by', type: 'uuid', nullable: true }) requestedBy!: string | null;
  @Column({ type: 'enum', enum: DataExportStatus, enumName: 'data_export_status_enum', default: DataExportStatus.REQUESTED }) status!: DataExportStatus;
  @Column({ type: 'varchar', length: 20, default: 'json' }) format!: string;
  @Column({ type: 'jsonb', nullable: true }) result!: Record<string, unknown> | null;
  @Column({ name: 'error_message', type: 'text', nullable: true }) errorMessage!: string | null;
  @Column({ name: 'started_at', type: 'timestamptz', nullable: true }) startedAt!: Date | null;
  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true }) completedAt!: Date | null;
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true }) expiresAt!: Date | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
