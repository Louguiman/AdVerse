import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { SupportTicketPriority, SupportTicketStatus } from '../../enums/database.enums';

@Entity('support_tickets')
@Index('uq_support_tickets_key', ['workspaceId', 'key'], { unique: true })
@Index('idx_support_tickets_status', ['workspaceId', 'status', 'priority', 'createdAt'])
export class SupportTicket extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ type: 'varchar', length: 100 }) key!: string;
  @Column({ type: 'varchar', length: 200 }) subject!: string;
  @Column({ type: 'enum', enum: SupportTicketStatus, enumName: 'support_ticket_status_enum', default: SupportTicketStatus.OPEN }) status!: SupportTicketStatus;
  @Column({ type: 'enum', enum: SupportTicketPriority, enumName: 'support_ticket_priority_enum', default: SupportTicketPriority.NORMAL }) priority!: SupportTicketPriority;
  @Column({ name: 'requester_id', type: 'uuid', nullable: true }) requesterId!: string | null;
  @Column({ name: 'assignee_id', type: 'uuid', nullable: true }) assigneeId!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'closed_at', type: 'timestamptz', nullable: true }) closedAt!: Date | null;
}
