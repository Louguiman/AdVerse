import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('business_idempotency_keys')
@Index('uq_business_idempotency_key', ['workspaceId', 'key'], { unique: true })
export class BusinessIdempotencyKey extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ type: 'varchar', length: 255 })
  key!: string;
}
