import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { MonetizationProviderAccountStatus } from '../../enums/database.enums';

@Entity('monetization_provider_accounts')
@Index('uq_monetization_provider_accounts_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_monetization_provider_accounts_workspace_provider', ['workspaceId', 'providerKey'])
export class MonetizationProviderAccount extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'provider_key', type: 'varchar', length: 80 }) providerKey!: string;
  @Column({ type: 'varchar', length: 160 }) name!: string;
  @Column({ type: 'enum', enum: MonetizationProviderAccountStatus, enumName: 'monetization_provider_account_status_enum', default: MonetizationProviderAccountStatus.PENDING }) status!: MonetizationProviderAccountStatus;
  @Column({ name: 'provider_id', type: 'uuid', nullable: true }) providerId!: string | null;
  @Column({ name: 'secret_ref', type: 'varchar', length: 255, nullable: true }) secretRef!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) config!: Record<string, unknown>;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true }) deletedAt!: Date | null;
}
