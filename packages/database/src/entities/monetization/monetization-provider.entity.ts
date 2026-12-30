import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('monetization_providers')
@Index('uq_mon_providers_key', ['workspaceId', 'providerKey'], { unique: true })
export class MonetizationProvider extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'provider_key', type: 'varchar', length: 60 }) providerKey!: string;
  @Column({ type: 'varchar', length: 120 }) name!: string;
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) capabilities!: string[];
  @Column({ name: 'config_schema', type: 'jsonb', default: () => "'{}'::jsonb" }) configSchema!: Record<string, unknown>;
  @Column({ type: 'varchar', length: 20, default: 'active' }) status!: string;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
}
