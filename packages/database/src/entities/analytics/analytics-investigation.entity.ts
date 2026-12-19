import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('analytics_investigations')
@Index('uq_analytics_investigations_insight', ['workspaceId', 'insightId'], { unique: true })
export class AnalyticsInvestigation extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'insight_id', type: 'uuid' }) insightId!: string;
  @Column({ type: 'varchar', length: 20, default: 'open' }) status!: string;
  @Column({ name: 'owner_id', type: 'uuid', nullable: true }) ownerId!: string | null;
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) notes!: unknown[];
  @Column({ type: 'text', nullable: true }) outcome!: string | null;
  @Column({ name: 'opened_at', type: 'timestamptz', default: () => 'now()' }) openedAt!: Date;
  @Column({ name: 'closed_at', type: 'timestamptz', nullable: true }) closedAt!: Date | null;
}
