import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('lead_recipients')
export class LeadRecipient extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'email', type: 'varchar' }) email!: string;
  @Column({ name: 'name', type: 'varchar', nullable: true }) name!: string | null;
  @Column({ name: 'phone', type: 'varchar', nullable: true }) phone!: string | null;
  @Column({ name: 'consent_status', type: 'varchar' }) consentStatus!: string;
  @Column({ name: 'consent_source', type: 'varchar', nullable: true }) consentSource!: string | null;
  @Column({ name: 'consent_at', type: 'timestamptz', nullable: true }) consentAt!: Date | null;
  @Column({ name: 'consent_expires_at', type: 'timestamptz', nullable: true }) consentExpiresAt!: Date | null;
  @Column({ name: 'retention_until', type: 'timestamptz' }) retentionUntil!: Date;
  @Column({ name: 'status', type: 'varchar' }) status!: string;
  @Column({ name: 'metadata', type: 'jsonb' }) metadata!: Record<string, unknown>;
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true }) deletedAt!: Date | null;
}
