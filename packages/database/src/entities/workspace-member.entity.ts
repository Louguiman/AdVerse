import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from './base.entity';
import { Workspace } from './workspace.entity';
import { WorkspaceRole } from './workspace-role.entity';
import { User } from './user.entity';
import { MemberStatus } from '../enums/database.enums';

@Entity('workspace_members')
@Index('uq_workspace_member_user', ['workspaceId', 'userId'], { unique: true })
@Index('uq_workspace_member_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_workspace_members_user', ['userId'])
export class WorkspaceMember extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ name: 'role_id', type: 'uuid' })
  roleId!: string;

  @ManyToOne(() => Workspace, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace!: Workspace;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @ManyToOne(() => WorkspaceRole, { onDelete: 'RESTRICT' })
  @JoinColumn([
    { name: 'workspace_id', referencedColumnName: 'workspaceId' },
    { name: 'role_id', referencedColumnName: 'id' },
  ])
  role!: WorkspaceRole;

  @Column({ type: 'enum', enum: MemberStatus, default: MemberStatus.ACTIVE })
  status!: MemberStatus;
}
