import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('billing_marketplace_provider_flows')
export class BillingMarketplaceProviderFlow extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'provider_key', type: 'varchar' }) providerKey!: string;
  @Column({ name: 'flow_type', type: 'varchar', default: 'licensed_provider' }) flowType!: string;
  @Column({ name: 'license_ref', type: 'varchar' }) licenseRef!: string;
  @Column({ name: 'status', type: 'varchar' }) status!: string;
  @Column({ name: 'custody_prohibited', type: 'boolean', default: true }) custodyProhibited!: boolean;
  @Column({ name: 'metadata', type: 'jsonb' }) metadata!: Record<string, unknown>;
}
