import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { FinanceRecognitionStatus } from '../../enums/database.enums';

@Entity('finance_recognition_events')
@Index('uq_finance_recognition_events_key', ['workspaceId', 'eventKey'], { unique: true })
@Index('idx_finance_recognition_events_entry', ['workspaceId', 'entryId'])
export class FinanceRecognitionEvent extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'entry_id', type: 'uuid' }) entryId!: string;
  @Column({ name: 'event_key', type: 'varchar', length: 180 }) eventKey!: string;
  @Column({ name: 'from_status', type: 'enum', enum: FinanceRecognitionStatus, enumName: 'finance_recognition_status_enum' }) fromStatus!: FinanceRecognitionStatus;
  @Column({ name: 'to_status', type: 'enum', enum: FinanceRecognitionStatus, enumName: 'finance_recognition_status_enum' }) toStatus!: FinanceRecognitionStatus;
  @Column({ name: 'occurred_at', type: 'timestamptz' }) occurredAt!: Date;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
}
