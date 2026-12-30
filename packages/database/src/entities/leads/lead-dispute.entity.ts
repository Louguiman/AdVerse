import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('lead_disputes')
export class LeadDispute extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'lead_event_id', type: 'uuid' }) leadEventId!: string;
  @Column({ name: 'reason', type: 'text' }) reason!: string;
  @Column({ name: 'status', type: 'varchar' }) status!: string;
  @Column({ name: 'resolution_note', type: 'text', nullable: true }) resolutionNote!: string | null;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
  @Column({ name: 'resolved_by', type: 'uuid', nullable: true }) resolvedBy!: string | null;
  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true }) resolvedAt!: Date | null;
}
