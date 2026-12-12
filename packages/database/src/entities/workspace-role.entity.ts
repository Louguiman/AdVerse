import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

@Entity('workspace_roles')
@Index('uq_workspace_roles_key', ['workspaceId', 'key'], { unique: true })
@Index('uq_workspace_roles_id_workspace', ['workspaceId', 'id'], { unique: true })
export class WorkspaceRole extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ type: 'varchar', length: 60 })
  key!: string;

  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  permissions!: string[];

  @Column({ name: 'is_system', type: 'boolean', default: false })
  isSystem!: boolean;
}
