import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { SearchIntent } from '../../enums/database.enums';

@Entity('keyword_clusters')
@Index('uq_keyword_clusters_workspace_slug', ['workspaceId', 'slug'], { unique: true })
export class KeywordCluster extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'topic_id', type: 'uuid', nullable: true })
  topicId!: string | null;

  @Column({ type: 'varchar', length: 160 })
  name!: string;

  @Column({ type: 'varchar', length: 160 })
  slug!: string;

  @Column({ type: 'enum', enum: SearchIntent, nullable: true })
  intent!: SearchIntent | null;

  @Column({ type: 'varchar', length: 12, default: 'en' })
  language!: string;
}
