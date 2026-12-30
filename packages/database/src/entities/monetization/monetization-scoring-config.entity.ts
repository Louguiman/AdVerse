import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('monetization_scoring_configs')
@Index('uq_mon_scoring_configs_version', ['workspaceId', 'key', 'version'], { unique: true })
export class MonetizationScoringConfig extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ type: 'varchar', length: 80, default: 'default' }) key!: string;
  @Column({ type: 'varchar', length: 40 }) version!: string;
  @Column({ type: 'jsonb' }) weights!: Record<string, number>;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) thresholds!: Record<string, number>;
  @Column({ name: 'config_hash', type: 'varchar', length: 64 }) configHash!: string;
  @Column({ name: 'is_active', type: 'boolean', default: false }) isActive!: boolean;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
}
