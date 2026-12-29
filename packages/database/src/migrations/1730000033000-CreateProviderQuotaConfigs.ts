import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateProviderQuotaConfigs1730000033000 implements MigrationInterface {
  name = 'CreateProviderQuotaConfigs1730000033000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE provider_quota_configs (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        provider_id varchar(60) NOT NULL,
        max_requests integer NOT NULL CHECK (max_requests > 0),
        max_cost numeric(12,4) NOT NULL DEFAULT 0 CHECK (max_cost >= 0),
        is_active boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_provider_quota_config_provider UNIQUE (workspace_id, provider_id)
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX uq_provider_quota_config_active
        ON provider_quota_configs (workspace_id, provider_id)
        WHERE is_active = true
    `);
    await queryRunner.query(`
      CREATE INDEX idx_provider_quota_configs_workspace
        ON provider_quota_configs (workspace_id, provider_id)
    `);
    await queryRunner.query(`ALTER TABLE provider_quota_configs ENABLE ROW LEVEL SECURITY`);
    await queryRunner.query(`ALTER TABLE provider_quota_configs FORCE ROW LEVEL SECURITY`);
    await queryRunner.query(`
      CREATE POLICY tenant_isolation ON provider_quota_configs
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
          GRANT SELECT, INSERT, UPDATE, DELETE ON provider_quota_configs TO adverse_app;
        END IF;
      END
      $$
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS provider_quota_configs`);
  }
}
