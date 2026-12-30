import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('billing_catalogs')
export class BillingCatalog extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'catalog_kind', type: 'varchar' }) catalogKind!: string;
  @Column({ name: 'key', type: 'varchar' }) key!: string;
  @Column({ name: 'name', type: 'varchar' }) name!: string;
  @Column({ name: 'status', type: 'varchar' }) status!: string;
  @Column({ name: 'metadata', type: 'jsonb' }) metadata!: Record<string, unknown>;
}
