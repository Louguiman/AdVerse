import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';
import { WorkspaceStatus, WorkspaceType } from '../enums/database.enums';

@Entity('workspaces')
@Index('uq_workspaces_slug', ['slug'], { unique: true })
export class Workspace extends BaseEntity {
  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'varchar', length: 100 })
  slug!: string;

  @Column({ type: 'enum', enum: WorkspaceType })
  type!: WorkspaceType;

  @Column({ type: 'enum', enum: WorkspaceStatus, default: WorkspaceStatus.ACTIVE })
  status!: WorkspaceStatus;

  @Column({ name: 'organization_id', type: 'uuid', nullable: true })
  organizationId!: string | null;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  settings!: Record<string, unknown>;
}
