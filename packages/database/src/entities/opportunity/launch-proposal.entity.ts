import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('launch_proposals')
@Index('idx_launch_proposals_opportunity', ['workspaceId', 'opportunityId', 'createdAt'])
export class LaunchProposal extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'opportunity_id', type: 'uuid' }) opportunityId!: string;
  @Column({ name: 'portfolio_id', type: 'uuid' }) portfolioId!: string;
  @Column({ name: 'proposed_by', type: 'uuid', nullable: true }) proposedBy!: string | null;
  @Column({ name: 'approved_by', type: 'uuid', nullable: true }) approvedBy!: string | null;
  @Column({ name: 'approved_at', type: 'timestamptz', nullable: true }) approvedAt!: Date | null;
  @Column({ name: 'launched_asset_id', type: 'uuid', nullable: true }) launchedAssetId!: string | null;
  @Column({ type: 'varchar', length: 160 }) name!: string;
  @Column({ type: 'varchar', length: 140 }) slug!: string;
  @Column({ type: 'varchar', length: 30, default: 'proposed' }) status!: string;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) plan!: Record<string, unknown>;
}
