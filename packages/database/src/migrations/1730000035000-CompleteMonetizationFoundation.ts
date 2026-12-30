import { MigrationInterface, QueryRunner } from 'typeorm';

export class CompleteMonetizationFoundation1730000035000 implements MigrationInterface {
  name = 'CompleteMonetizationFoundation1730000035000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE monetization_providers (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        provider_key varchar(60) NOT NULL,
        name varchar(120) NOT NULL,
        capabilities jsonb NOT NULL DEFAULT '[]'::jsonb,
        config_schema jsonb NOT NULL DEFAULT '{}'::jsonb,
        status varchar(20) NOT NULL DEFAULT 'active',
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_mon_providers_key UNIQUE (workspace_id, provider_key),
        CONSTRAINT uq_mon_providers_composite UNIQUE (workspace_id, id),
        CONSTRAINT chk_mon_providers_status CHECK (status IN ('active', 'disabled'))
      )
    `);
    await queryRunner.query(`
      CREATE TABLE monetization_scoring_configs (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key varchar(80) NOT NULL DEFAULT 'default',
        version varchar(40) NOT NULL,
        weights jsonb NOT NULL,
        thresholds jsonb NOT NULL DEFAULT '{}'::jsonb,
        config_hash varchar(64) NOT NULL,
        is_active boolean NOT NULL DEFAULT false,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_mon_scoring_configs_version UNIQUE (workspace_id, key, version),
        CONSTRAINT uq_mon_scoring_configs_composite UNIQUE (workspace_id, id)
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX uq_mon_scoring_configs_active
        ON monetization_scoring_configs (workspace_id, key) WHERE is_active = true
    `);
    await queryRunner.query(`ALTER TABLE monetization_provider_accounts ADD COLUMN provider_id uuid`);
    await queryRunner.query(`
      ALTER TABLE monetization_provider_accounts
        ADD CONSTRAINT fk_mon_provider_accounts_provider
        FOREIGN KEY (workspace_id, provider_id) REFERENCES monetization_providers (workspace_id, id) ON DELETE RESTRICT
    `);
    await queryRunner.query(`ALTER TABLE monetization_assessments ADD COLUMN scoring_config_id uuid`);
    await queryRunner.query(`
      ALTER TABLE monetization_assessments
        ADD CONSTRAINT fk_mon_assessments_scoring_config
        FOREIGN KEY (workspace_id, scoring_config_id) REFERENCES monetization_scoring_configs (workspace_id, id) ON DELETE RESTRICT
    `);
    for (const table of ['monetization_providers', 'monetization_scoring_configs']) {
      await queryRunner.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
      await queryRunner.query(`ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`);
      await queryRunner.query(`
        CREATE POLICY tenant_isolation ON ${table}
          USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
          WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
      `);
    }
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
          GRANT SELECT, INSERT, UPDATE, DELETE ON monetization_providers, monetization_scoring_configs TO adverse_app;
        END IF;
      END
      $$
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE monetization_assessments DROP CONSTRAINT IF EXISTS fk_mon_assessments_scoring_config`);
    await queryRunner.query(`ALTER TABLE monetization_assessments DROP COLUMN IF EXISTS scoring_config_id`);
    await queryRunner.query(`ALTER TABLE monetization_provider_accounts DROP CONSTRAINT IF EXISTS fk_mon_provider_accounts_provider`);
    await queryRunner.query(`ALTER TABLE monetization_provider_accounts DROP COLUMN IF EXISTS provider_id`);
    await queryRunner.query(`DROP TABLE IF EXISTS monetization_scoring_configs`);
    await queryRunner.query(`DROP TABLE IF EXISTS monetization_providers`);
  }
}
