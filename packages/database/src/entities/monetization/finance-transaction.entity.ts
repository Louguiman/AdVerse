import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { FinanceTransactionStatus } from '../../enums/database.enums';

@Entity('finance_transactions')
@Index('uq_finance_transactions_key', ['workspaceId', 'transactionKey'], { unique: true })
@Index('idx_finance_transactions_occurred', ['workspaceId', 'occurredAt'])
export class FinanceTransaction extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'transaction_key', type: 'varchar', length: 180 }) transactionKey!: string;
  @Column({ name: 'source_type', type: 'varchar', length: 40, nullable: true }) sourceType!: string | null;
  @Column({ name: 'source_id', type: 'uuid', nullable: true }) sourceId!: string | null;
  @Column({ type: 'varchar', length: 240 }) description!: string;
  @Column({ type: 'varchar', length: 3, default: 'XXX' }) currency!: string;
  @Column({ type: 'enum', enum: FinanceTransactionStatus, enumName: 'finance_transaction_status_enum', default: FinanceTransactionStatus.DRAFT }) status!: FinanceTransactionStatus;
  @Column({ name: 'occurred_at', type: 'timestamptz' }) occurredAt!: Date;
  @Column({ name: 'posted_at', type: 'timestamptz', nullable: true }) postedAt!: Date | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
}
