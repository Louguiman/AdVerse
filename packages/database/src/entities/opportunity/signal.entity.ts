import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { SignalType } from '../../enums/database.enums';

@Entity('signals')
@Index('idx_signals_workspace_observed', ['workspaceId', 'observedAt'])
@Index('idx_signals_topic', ['workspaceId', 'topicId'])
export class Signal extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'source_id', type: 'uuid', nullable: true })
  sourceId!: string | null;

  @Column({ name: 'topic_id', type: 'uuid', nullable: true })
  topicId!: string | null;

  @Column({ name: 'signal_type', type: 'enum', enum: SignalType })
  signalType!: SignalType;

  @Column({ type: 'varchar', length: 255 })
  title!: string;

  @Column({ name: 'external_ref', type: 'varchar', length: 255, nullable: true })
  externalRef!: string | null;

  @Column({ name: 'observed_at', type: 'timestamptz' })
  observedAt!: Date;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  payload!: Record<string, unknown>;
}
