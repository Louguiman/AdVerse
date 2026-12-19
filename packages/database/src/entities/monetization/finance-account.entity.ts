import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { FinanceAccountType } from '../../enums/database.enums';

@Entity('finance_accounts')
@Index('uq_finance_accounts_code', ['workspaceId', 'code'], { unique: true })
export class FinanceAccount extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ type: 'varchar', length: 40 }) code!: string;
  @Column({ type: 'varchar', length: 160 }) name!: string;
  @Column({ type: 'enum', enum: FinanceAccountType, enumName: 'finance_account_type_enum' }) type!: FinanceAccountType;
  @Column({ type: 'varchar', length: 3, default: 'XXX' }) currency!: string;
  @Column({ name: 'external_ref', type: 'varchar', length: 160, nullable: true }) externalRef!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true }) deletedAt!: Date | null;
}
