import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMonetizationFoundation1730000017000 implements MigrationInterface {
  name = 'CreateMonetizationFoundation1730000017000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE monetization_channel_kind_enum AS ENUM ('ads','affiliate','sponsorship','leadgen','billing','marketplace')`);
    await queryRunner.query(`CREATE TYPE monetization_channel_status_enum AS ENUM ('draft','active','paused','archived')`);
    await queryRunner.query(`CREATE TYPE monetization_provider_account_status_enum AS ENUM ('pending','connected','error','disabled')`);
    await queryRunner.query(`CREATE TYPE monetization_assessment_status_enum AS ENUM ('draft','recommended','approved','rejected')`);

    await queryRunner.query(`
      CREATE TABLE monetization_channels (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        asset_id uuid NULL REFERENCES assets(id) ON DELETE CASCADE,
        key varchar(80) NOT NULL,
        name varchar(160) NOT NULL,
        kind monetization_channel_kind_enum NOT NULL,
        status monetization_channel_status_enum NOT NULL DEFAULT 'draft',
        provider_key varchar(80) NULL,
        config jsonb NOT NULL DEFAULT '{}'::jsonb,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz NULL
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_monetization_channels_id_workspace ON monetization_channels(workspace_id, id)`);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_monetization_channels_workspace_key ON monetization_channels(workspace_id, asset_id, key) WHERE deleted_at IS NULL`);
    await queryRunner.query(`CREATE INDEX idx_monetization_channels_workspace_asset ON monetization_channels(workspace_id, asset_id)`);

    await queryRunner.query(`
      CREATE TABLE monetization_profiles (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        asset_id uuid NULL REFERENCES assets(id) ON DELETE CASCADE,
        key varchar(80) NOT NULL,
        name varchar(160) NOT NULL,
        status monetization_channel_status_enum NOT NULL DEFAULT 'draft',
        scoring_version varchar(40) NOT NULL DEFAULT 'v1',
        config jsonb NOT NULL DEFAULT '{}'::jsonb,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz NULL
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_monetization_profiles_id_workspace ON monetization_profiles(workspace_id, id)`);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_monetization_profiles_workspace_key ON monetization_profiles(workspace_id, asset_id, key) WHERE deleted_at IS NULL`);

    await queryRunner.query(`
      CREATE TABLE monetization_provider_accounts (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        provider_key varchar(80) NOT NULL,
        name varchar(160) NOT NULL,
        status monetization_provider_account_status_enum NOT NULL DEFAULT 'pending',
        secret_ref varchar(255) NULL,
        config jsonb NOT NULL DEFAULT '{}'::jsonb,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz NULL
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_monetization_provider_accounts_id_workspace ON monetization_provider_accounts(workspace_id, id)`);
    await queryRunner.query(`CREATE INDEX idx_monetization_provider_accounts_workspace_provider ON monetization_provider_accounts(workspace_id, provider_key)`);

    await queryRunner.query(`
      CREATE TABLE monetization_channel_configurations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        channel_id uuid NOT NULL,
        provider_account_id uuid NULL,
        version int NOT NULL DEFAULT 1,
        status monetization_channel_status_enum NOT NULL DEFAULT 'draft',
        config jsonb NOT NULL DEFAULT '{}'::jsonb,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_monetization_channel_config_channel FOREIGN KEY (workspace_id, channel_id) REFERENCES monetization_channels(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT fk_monetization_channel_config_provider_account FOREIGN KEY (workspace_id, provider_account_id) REFERENCES monetization_provider_accounts(workspace_id, id) ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_monetization_channel_configs_id_workspace ON monetization_channel_configurations(workspace_id, id)`);
    await queryRunner.query(`CREATE INDEX idx_monetization_channel_configs_workspace_channel ON monetization_channel_configurations(workspace_id, channel_id, version DESC)`);

    await queryRunner.query(`
      CREATE TABLE monetization_assessments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        asset_id uuid NULL REFERENCES assets(id) ON DELETE CASCADE,
        profile_id uuid NULL,
        status monetization_assessment_status_enum NOT NULL DEFAULT 'draft',
        scoring_version varchar(40) NOT NULL DEFAULT 'v1',
        score numeric(8,4) NULL,
        recommendation jsonb NOT NULL DEFAULT '{}'::jsonb,
        rationale jsonb NOT NULL DEFAULT '{}'::jsonb,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_monetization_assessments_profile FOREIGN KEY (workspace_id, profile_id) REFERENCES monetization_profiles(workspace_id, id) ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_monetization_assessments_id_workspace ON monetization_assessments(workspace_id, id)`);
    await queryRunner.query(`CREATE INDEX idx_monetization_assessments_workspace_asset ON monetization_assessments(workspace_id, asset_id, created_at DESC)`);

    for (const table of [
      'monetization_channels',
      'monetization_profiles',
      'monetization_provider_accounts',
      'monetization_channel_configurations',
      'monetization_assessments',
    ]) {
      await queryRunner.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
      await queryRunner.query(`ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`);
      await queryRunner.query(`CREATE POLICY ${table}_workspace_isolation ON ${table}
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)`);
      await queryRunner.query(`DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
          EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO adverse_app';
        END IF;
      END $$;`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [
      'monetization_assessments',
      'monetization_channel_configurations',
      'monetization_provider_accounts',
      'monetization_profiles',
      'monetization_channels',
    ]) {
      await queryRunner.query(`DROP POLICY IF EXISTS ${table}_workspace_isolation ON ${table}`);
      await queryRunner.query(`DROP TABLE IF EXISTS ${table}`);
    }
    await queryRunner.query(`DROP TYPE IF EXISTS monetization_assessment_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS monetization_provider_account_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS monetization_channel_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS monetization_channel_kind_enum`);
  }
}
