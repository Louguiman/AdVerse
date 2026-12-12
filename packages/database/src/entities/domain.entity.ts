import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';
import { DomainType, SslStatus, VerificationStatus } from '../enums/database.enums';

@Entity('domains')
@Index('uq_domains_hostname', ['hostname'], { unique: true })
@Index('idx_domains_asset', ['workspaceId', 'assetId'])
export class Domain extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'asset_id', type: 'uuid' })
  assetId!: string;

  @Column({ type: 'varchar', length: 253 })
  hostname!: string;

  @Column({ name: 'domain_type', type: 'enum', enum: DomainType })
  domainType!: DomainType;

  @Column({ name: 'is_primary', type: 'boolean', default: false })
  isPrimary!: boolean;

  @Column({ name: 'verification_status', type: 'enum', enum: VerificationStatus, default: VerificationStatus.PENDING })
  verificationStatus!: VerificationStatus;

  @Column({ name: 'ssl_status', type: 'enum', enum: SslStatus, default: SslStatus.PENDING })
  sslStatus!: SslStatus;

  @Column({ name: 'verified_at', type: 'timestamptz', nullable: true })
  verifiedAt!: Date | null;
}
