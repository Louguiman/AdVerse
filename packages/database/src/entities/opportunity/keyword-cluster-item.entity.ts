import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('keyword_cluster_items')
@Index('uq_keyword_cluster_items', ['workspaceId', 'clusterId', 'keywordId'], { unique: true })
export class KeywordClusterItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'cluster_id', type: 'uuid' })
  clusterId!: string;

  @Column({ name: 'keyword_id', type: 'uuid' })
  keywordId!: string;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
