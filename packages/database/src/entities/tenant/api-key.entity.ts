import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { ApiKeyStatus } from '../../enums/database.enums';

@Entity('api_keys')
@Index('uq_api_keys_hash', ['keyHash'], { unique: true })
@Index('idx_api_keys_workspace_status', ['workspaceId', 'status', 'createdAt'])
export class ApiKey extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ type: 'varchar', length: 120 }) name!: string;
  @Column({ name: 'key_prefix', type: 'varchar', length: 16 }) keyPrefix!: string;
  @Column({ name: 'key_hash', type: 'varchar', length: 64 }) keyHash!: string;
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) scopes!: string[];
  @Column({ type: 'enum', enum: ApiKeyStatus, enumName: 'api_key_status_enum', default: ApiKeyStatus.ACTIVE }) status!: ApiKeyStatus;
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true }) expiresAt!: Date | null;
  @Column({ name: 'last_used_at', type: 'timestamptz', nullable: true }) lastUsedAt!: Date | null;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true }) revokedAt!: Date | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
