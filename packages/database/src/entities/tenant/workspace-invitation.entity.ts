import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { WorkspaceInvitationStatus } from '../../enums/database.enums';

@Entity('workspace_invitations')
@Index('idx_workspace_invitations_workspace_status', ['workspaceId', 'status', 'createdAt'])
export class WorkspaceInvitation extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ type: 'varchar', length: 320 }) email!: string;
  @Column({ name: 'role_id', type: 'uuid' }) roleId!: string;
  @Column({ name: 'token_hash', type: 'varchar', length: 64 }) tokenHash!: string;
  @Column({ type: 'enum', enum: WorkspaceInvitationStatus, enumName: 'workspace_invitation_status_enum', default: WorkspaceInvitationStatus.PENDING }) status!: WorkspaceInvitationStatus;
  @Column({ name: 'invited_by', type: 'uuid', nullable: true }) invitedBy!: string | null;
  @Column({ name: 'expires_at', type: 'timestamptz' }) expiresAt!: Date;
  @Column({ name: 'accepted_at', type: 'timestamptz', nullable: true }) acceptedAt!: Date | null;
  @Column({ name: 'accepted_by', type: 'uuid', nullable: true }) acceptedBy!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
