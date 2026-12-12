import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';
import { IntegrationStatus } from '../enums/database.enums';

@Entity('integrations')
@Index('uq_integration_external_account', ['workspaceId', 'provider', 'externalAccountId'], { unique: true })
export class Integration extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ type: 'varchar', length: 80 })
  provider!: string;

  @Column({ type: 'varchar', length: 60 })
  category!: string;

  @Column({ type: 'enum', enum: IntegrationStatus, default: IntegrationStatus.PENDING })
  status!: IntegrationStatus;

  @Column({ name: 'external_account_id', type: 'varchar', length: 255, nullable: true })
  externalAccountId!: string | null;

  @Column({ name: 'secret_reference', type: 'text', nullable: true })
  secretReference!: string | null;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  metadata!: Record<string, unknown>;
}
