import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { OrganizationStatus } from '../../enums/database.enums';

@Entity('organizations')
@Index('uq_organizations_key', ['key'], { unique: true })
@Index('uq_organizations_slug', ['slug'], { unique: true })
export class Organization extends BaseEntity {
  @Column({ type: 'varchar', length: 80 }) key!: string;
  @Column({ type: 'varchar', length: 160 }) name!: string;
  @Column({ type: 'varchar', length: 100 }) slug!: string;
  @Column({ type: 'enum', enum: OrganizationStatus, enumName: 'organization_status_enum', default: OrganizationStatus.ACTIVE }) status!: OrganizationStatus;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) settings!: Record<string, unknown>;
  @Column({ name: 'created_by', type: 'uuid' }) createdBy!: string;
}
