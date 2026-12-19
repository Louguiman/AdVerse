import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('affiliate_clicks')
@Index('uq_affiliate_clicks_dedupe', ['workspaceId', 'dedupeKey'], { unique: true })
@Index('idx_affiliate_clicks_link_occurred', ['workspaceId', 'linkId', 'occurredAt'])
export class AffiliateClick extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'link_id', type: 'uuid' }) linkId!: string;
  @Column({ name: 'dedupe_key', type: 'varchar', length: 180 }) dedupeKey!: string;
  @Column({ name: 'provider_click_id', type: 'varchar', length: 120, nullable: true }) providerClickId!: string | null;
  @Column({ name: 'occurred_at', type: 'timestamptz', default: () => 'now()' }) occurredAt!: Date;
  @Column({ type: 'text', nullable: true }) referrer!: string | null;
  @Column({ name: 'user_agent_hash', type: 'varchar', length: 64, nullable: true }) userAgentHash!: string | null;
  @Column({ name: 'ip_hash', type: 'varchar', length: 64, nullable: true }) ipHash!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
