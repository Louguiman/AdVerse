import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { SearchIntent } from '../../enums/database.enums';

@Entity('keywords')
@Index('uq_keywords_workspace_term_market', ['workspaceId', 'term', 'language', 'country'], { unique: true })
export class Keyword extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'topic_id', type: 'uuid', nullable: true })
  topicId!: string | null;

  @Column({ type: 'varchar', length: 255 })
  term!: string;

  @Column({ type: 'varchar', length: 12, default: 'en' })
  language!: string;

  @Column({ type: 'varchar', length: 8, default: 'US' })
  country!: string;

  @Column({ type: 'enum', enum: SearchIntent, nullable: true })
  intent!: SearchIntent | null;
}
