import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDataExportRequests1730000025000 implements MigrationInterface {
  name = 'CreateDataExportRequests1730000025000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE data_export_status_enum AS ENUM ('requested','processing','completed','failed'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`
      CREATE TABLE data_export_requests (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        requested_by uuid REFERENCES users(id) ON DELETE SET NULL,
        status data_export_status_enum NOT NULL DEFAULT 'requested',
        format varchar(20) NOT NULL DEFAULT 'json',
        result jsonb,
        error_message text,
        started_at timestamptz,
        completed_at timestamptz,
        expires_at timestamptz,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_data_export_requests_workspace_status ON data_export_requests (workspace_id, status, created_at DESC)`);
    await queryRunner.query(`ALTER TABLE data_export_requests ENABLE ROW LEVEL SECURITY`);
    await queryRunner.query(`ALTER TABLE data_export_requests FORCE ROW LEVEL SECURITY`);
    await queryRunner.query(`
      CREATE POLICY tenant_isolation ON data_export_requests
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
          GRANT SELECT, INSERT, UPDATE, DELETE ON data_export_requests TO adverse_app;
        END IF;
      END;
      $$
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS data_export_requests`);
    await queryRunner.query(`DROP TYPE IF EXISTS data_export_status_enum`);
  }
}
