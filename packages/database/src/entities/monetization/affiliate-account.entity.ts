import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { MonetizationChannelStatus } from '../../enums/database.enums';

@Entity('affiliate_accounts')
@Index('uq_affiliate_accounts_program_name', ['workspaceId', 'programId', 'name'], { unique: true })
export class AffiliateAccount extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'program_id', type: 'uuid' }) programId!: string;
  @Column({ name: 'provider_account_id', type: 'uuid', nullable: true }) providerAccountId!: string | null;
  @Column({ type: 'varchar', length: 160 }) name!: string;
  @Column({ type: 'enum', enum: MonetizationChannelStatus, enumName: 'monetization_channel_status_enum', default: MonetizationChannelStatus.DRAFT }) status!: MonetizationChannelStatus;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) config!: Record<string, unknown>;
  @Column({ name: 'secret_ref', type: 'varchar', length: 200, nullable: true }) secretRef!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true }) deletedAt!: Date | null;
}
