import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('opportunity_signals')
@Index('uq_opportunity_signal', ['workspaceId', 'opportunityId', 'signalId'], { unique: true })
export class OpportunitySignal {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'opportunity_id', type: 'uuid' })
  opportunityId!: string;

  @Column({ name: 'signal_id', type: 'uuid' })
  signalId!: string;

  @Column({ type: 'varchar', length: 40, default: 'supporting' })
  relationship!: string;

  @Column({ type: 'text', nullable: true })
  explanation!: string | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
