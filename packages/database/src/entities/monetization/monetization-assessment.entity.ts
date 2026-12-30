import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { MonetizationAssessmentStatus } from '../../enums/database.enums';

@Entity('monetization_assessments')
@Index('uq_monetization_assessments_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_monetization_assessments_workspace_asset', ['workspaceId', 'assetId', 'createdAt'])
export class MonetizationAssessment extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'asset_id', type: 'uuid', nullable: true }) assetId!: string | null;
  @Column({ name: 'profile_id', type: 'uuid', nullable: true }) profileId!: string | null;
  @Column({ type: 'enum', enum: MonetizationAssessmentStatus, enumName: 'monetization_assessment_status_enum', default: MonetizationAssessmentStatus.DRAFT }) status!: MonetizationAssessmentStatus;
  @Column({ name: 'scoring_config_id', type: 'uuid', nullable: true }) scoringConfigId!: string | null;
  @Column({ name: 'scoring_version', type: 'varchar', length: 40, default: 'v1' }) scoringVersion!: string;
  @Column({ type: 'numeric', precision: 8, scale: 4, nullable: true }) score!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) recommendation!: Record<string, unknown>;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) rationale!: Record<string, unknown>;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
}
