import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateIdempotencyRecords1730000029000 implements MigrationInterface {
  name = 'CreateIdempotencyRecords1730000029000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE idempotency_records (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key text NOT NULL,
        method varchar(10) NOT NULL,
        route text NOT NULL,
        request_hash text NOT NULL,
        status_code integer NOT NULL,
        response_body jsonb,
        expires_at timestamptz NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      ALTER TABLE idempotency_records
        ADD CONSTRAINT uq_idempotency_records_workspace_key UNIQUE (workspace_id, key)
    `);
    await queryRunner.query(`CREATE INDEX idx_idempotency_records_workspace_expires_at ON idempotency_records (workspace_id, expires_at)`);
    await queryRunner.query(`ALTER TABLE idempotency_records ENABLE ROW LEVEL SECURITY`);
    await queryRunner.query(`ALTER TABLE idempotency_records FORCE ROW LEVEL SECURITY`);
    await queryRunner.query(`
      CREATE POLICY tenant_isolation ON idempotency_records
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
          GRANT SELECT, INSERT, UPDATE, DELETE ON idempotency_records TO adverse_app;
        END IF;
      END
      $$
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS idempotency_records`);
  }
}
