import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDataDeletionRequests1730000026000 implements MigrationInterface {
  name = 'CreateDataDeletionRequests1730000026000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE data_deletion_status_enum AS ENUM ('requested','approved','rejected','processing','completed','failed'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`
      CREATE TABLE data_deletion_requests (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid REFERENCES workspaces(id) ON DELETE SET NULL,
        workspace_slug varchar(100) NOT NULL,
        requested_by uuid REFERENCES users(id) ON DELETE SET NULL,
        status data_deletion_status_enum NOT NULL DEFAULT 'requested',
        reason text,
        approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
        approved_at timestamptz,
        completed_at timestamptz,
        result jsonb,
        error_message text,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_data_deletion_requests_workspace_status ON data_deletion_requests (workspace_id, status, created_at DESC)`);
    await queryRunner.query(`CREATE INDEX idx_data_deletion_requests_requester ON data_deletion_requests (requested_by, created_at DESC)`);
    await queryRunner.query(`ALTER TABLE data_deletion_requests ENABLE ROW LEVEL SECURITY`);
    await queryRunner.query(`ALTER TABLE data_deletion_requests FORCE ROW LEVEL SECURITY`);
    await queryRunner.query(`
      CREATE POLICY tenant_or_requester ON data_deletion_requests
        USING (
          workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid
          OR requested_by = NULLIF(current_setting('app.user_id', true), '')::uuid
        )
        WITH CHECK (
          workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid
          OR requested_by = NULLIF(current_setting('app.user_id', true), '')::uuid
        )
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
          GRANT SELECT, INSERT, UPDATE, DELETE ON data_deletion_requests TO adverse_app;
        END IF;
      END;
      $$
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS data_deletion_requests`);
    await queryRunner.query(`DROP TYPE IF EXISTS data_deletion_status_enum`);
  }
}
