import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { FinanceEntrySide, FinanceRecognitionStatus } from '../../enums/database.enums';

@Entity('finance_entries')
@Index('idx_finance_entries_transaction', ['workspaceId', 'transactionId'])
@Index('idx_finance_entries_recognition', ['workspaceId', 'recognitionStatus'])
@Index('idx_finance_entries_asset', ['workspaceId', 'assetId'])
export class FinanceEntry extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'transaction_id', type: 'uuid' }) transactionId!: string;
  @Column({ name: 'account_id', type: 'uuid' }) accountId!: string;
  @Column({ type: 'enum', enum: FinanceEntrySide, enumName: 'finance_entry_side_enum' }) side!: FinanceEntrySide;
  @Column({ type: 'numeric', precision: 20, scale: 4 }) amount!: string;
  @Column({ type: 'varchar', length: 3, default: 'XXX' }) currency!: string;
  @Column({ name: 'recognition_status', type: 'enum', enum: FinanceRecognitionStatus, enumName: 'finance_recognition_status_enum', default: FinanceRecognitionStatus.ESTIMATED }) recognitionStatus!: FinanceRecognitionStatus;
  @Column({ name: 'asset_id', type: 'uuid', nullable: true }) assetId!: string | null;
  @Column({ name: 'attribution_id', type: 'uuid', nullable: true }) attributionId!: string | null;
  @Column({ name: 'source_type', type: 'varchar', length: 40, nullable: true }) sourceType!: string | null;
  @Column({ name: 'source_id', type: 'uuid', nullable: true }) sourceId!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
