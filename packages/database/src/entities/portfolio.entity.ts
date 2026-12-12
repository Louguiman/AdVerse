import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';
import { PortfolioStatus } from '../enums/database.enums';

@Entity('portfolios')
@Index('uq_portfolio_workspace_slug', ['workspaceId', 'slug'], { unique: true })
@Index('uq_portfolio_id_workspace', ['workspaceId', 'id'], { unique: true })
export class Portfolio extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ type: 'varchar', length: 140 })
  name!: string;

  @Column({ type: 'varchar', length: 120 })
  slug!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'enum', enum: PortfolioStatus, default: PortfolioStatus.ACTIVE })
  status!: PortfolioStatus;
}
