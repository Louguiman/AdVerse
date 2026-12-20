import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { MemberStatus, OrganizationRole } from '../../enums/database.enums';

@Entity('organization_members')
@Index('uq_organization_members_org_user', ['organizationId', 'userId'], { unique: true })
@Index('idx_organization_members_user', ['userId', 'status'])
export class OrganizationMember extends BaseEntity {
  @Column({ name: 'organization_id', type: 'uuid' }) organizationId!: string;
  @Column({ name: 'user_id', type: 'uuid' }) userId!: string;
  @Column({ type: 'enum', enum: OrganizationRole, enumName: 'organization_role_enum', default: OrganizationRole.MEMBER }) role!: OrganizationRole;
  @Column({ type: 'enum', enum: MemberStatus, enumName: 'member_status', default: MemberStatus.ACTIVE }) status!: MemberStatus;
}
