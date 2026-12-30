import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('sponsorship_campaigns')
export class SponsorshipCampaign extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'advertiser_id', type: 'uuid' }) advertiserId!: string;
  @Column({ name: 'name', type: 'varchar' }) name!: string;
  @Column({ name: 'slug', type: 'varchar' }) slug!: string;
  @Column({ name: 'status', type: 'varchar' }) status!: string;
  @Column({ name: 'budget_amount', type: 'numeric' }) budgetAmount!: string;
  @Column({ name: 'currency', type: 'char' }) currency!: string;
  @Column({ name: 'starts_at', type: 'timestamptz', nullable: true }) startsAt!: Date | null;
  @Column({ name: 'ends_at', type: 'timestamptz', nullable: true }) endsAt!: Date | null;
  @Column({ name: 'metadata', type: 'jsonb' }) metadata!: Record<string, unknown>;
}
