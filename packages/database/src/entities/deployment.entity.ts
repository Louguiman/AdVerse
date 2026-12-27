import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';
import { DeploymentEnvironment, DeploymentStatus } from '../enums/database.enums';

@Entity('deployments')
@Index('idx_deployments_asset_created', ['workspaceId', 'assetId', 'createdAt'])
@Index('idx_deployments_status', ['status'])
export class Deployment extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'asset_id', type: 'uuid' })
  assetId!: string;

  @Column({ type: 'enum', enum: DeploymentEnvironment })
  environment!: DeploymentEnvironment;

  @Column({ type: 'varchar', length: 80 })
  version!: string;

  @Column({ type: 'enum', enum: DeploymentStatus, default: DeploymentStatus.QUEUED })
  status!: DeploymentStatus;

  @Column({ name: 'deployment_url', type: 'text', nullable: true })
  deploymentUrl!: string | null;

  @Column({ name: 'deployed_at', type: 'timestamptz', nullable: true })
  deployedAt!: Date | null;

  @Column({ name: 'error_message', type: 'text', nullable: true })
  errorMessage!: string | null;

  @Column({ name: 'publication_id', type: 'uuid', nullable: true })
  publicationId!: string | null;

  @Column({ name: 'domain_id', type: 'uuid', nullable: true })
  domainId!: string | null;

  @Column({ name: 'health_status', type: 'varchar', length: 30, nullable: true })
  healthStatus!: string | null;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finishedAt!: Date | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;
}
