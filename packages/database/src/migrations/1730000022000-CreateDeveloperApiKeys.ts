import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDeveloperApiKeys1730000022000 implements MigrationInterface {
  name = 'CreateDeveloperApiKeys1730000022000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE api_key_status_enum AS ENUM ('active','revoked'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`
      CREATE TABLE api_keys (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        name varchar(120) NOT NULL,
        key_prefix varchar(16) NOT NULL,
        key_hash varchar(64) NOT NULL,
        scopes jsonb NOT NULL DEFAULT '[]'::jsonb,
        status api_key_status_enum NOT NULL DEFAULT 'active',
        expires_at timestamptz,
        last_used_at timestamptz,
        created_by uuid REFERENCES users(id) ON DELETE SET NULL,
        revoked_at timestamptz,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_api_keys_hash ON api_keys (key_hash)`);
    await queryRunner.query(`CREATE INDEX idx_api_keys_workspace_status ON api_keys (workspace_id, status, created_at DESC)`);
    await queryRunner.query(`ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY`);
    await queryRunner.query(`ALTER TABLE api_keys FORCE ROW LEVEL SECURITY`);
    await queryRunner.query(`
      CREATE POLICY tenant_isolation ON api_keys
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
    `);
    await queryRunner.query(`
      CREATE POLICY api_key_lookup ON api_keys
        FOR SELECT
        USING (key_hash = NULLIF(current_setting('app.api_key_hash', true), ''))
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
          GRANT SELECT, INSERT, UPDATE, DELETE ON api_keys TO adverse_app;
        END IF;
      END;
      $$
    `);
    await queryRunner.query(`
      UPDATE workspace_roles wr
      SET permissions = (
        SELECT COALESCE(jsonb_agg(DISTINCT permission), '[]'::jsonb)
        FROM jsonb_array_elements_text(
          wr.permissions || '["developer.read","developer.manage"]'::jsonb
        ) AS permission
      )
      WHERE is_system = true AND key IN ('admin', 'operator')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE workspace_roles wr
      SET permissions = (
        SELECT COALESCE(jsonb_agg(permission), '[]'::jsonb)
        FROM jsonb_array_elements_text(wr.permissions) AS permission
        WHERE permission <> ALL (ARRAY['developer.read','developer.manage'])
      )
      WHERE is_system = true AND key IN ('admin', 'operator')
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS api_keys`);
    await queryRunner.query(`DROP TYPE IF EXISTS api_key_status_enum`);
  }
}
