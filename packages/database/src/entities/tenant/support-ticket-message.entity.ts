import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('support_ticket_messages')
@Index('idx_support_ticket_messages_ticket', ['workspaceId', 'ticketId', 'createdAt'])
export class SupportTicketMessage extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'ticket_id', type: 'uuid' }) ticketId!: string;
  @Column({ name: 'author_id', type: 'uuid', nullable: true }) authorId!: string | null;
  @Column({ type: 'text' }) body!: string;
  @Column({ type: 'boolean', default: false }) internal!: boolean;
}
