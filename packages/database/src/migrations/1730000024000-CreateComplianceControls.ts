import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateComplianceControls1730000024000 implements MigrationInterface {
  name = 'CreateComplianceControls1730000024000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE retention_action_enum AS ENUM ('delete','anonymize'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE retention_policy_status_enum AS ENUM ('active','disabled'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`
      CREATE TABLE retention_policies (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        resource_type varchar(80) NOT NULL,
        retention_days integer NOT NULL,
        action retention_action_enum NOT NULL DEFAULT 'delete',
        status retention_policy_status_enum NOT NULL DEFAULT 'active',
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_retention_policies_workspace_resource ON retention_policies (workspace_id, resource_type)`);
    await queryRunner.query(`ALTER TABLE retention_policies ENABLE ROW LEVEL SECURITY`);
    await queryRunner.query(`ALTER TABLE retention_policies FORCE ROW LEVEL SECURITY`);
    await queryRunner.query(`
      CREATE POLICY tenant_isolation ON retention_policies
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
          GRANT SELECT, INSERT, UPDATE, DELETE ON retention_policies TO adverse_app;
        END IF;
      END;
      $$
    `);
    await queryRunner.query(`
      UPDATE workspace_roles wr
      SET permissions = (
        SELECT COALESCE(jsonb_agg(DISTINCT permission), '[]'::jsonb)
        FROM jsonb_array_elements_text(
          wr.permissions || '["compliance.read","compliance.manage"]'::jsonb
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
        WHERE permission <> ALL (ARRAY['compliance.read','compliance.manage'])
      )
      WHERE is_system = true AND key IN ('admin', 'operator')
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS retention_policies`);
    await queryRunner.query(`DROP TYPE IF EXISTS retention_policy_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS retention_action_enum`);
  }
}
