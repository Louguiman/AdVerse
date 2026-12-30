import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('sponsorship_advertisers')
export class SponsorshipAdvertiser extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'name', type: 'varchar' }) name!: string;
  @Column({ name: 'slug', type: 'varchar' }) slug!: string;
  @Column({ name: 'contact_email', type: 'varchar', nullable: true }) contactEmail!: string | null;
  @Column({ name: 'status', type: 'varchar' }) status!: string;
  @Column({ name: 'metadata', type: 'jsonb' }) metadata!: Record<string, unknown>;
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true }) deletedAt!: Date | null;
}
