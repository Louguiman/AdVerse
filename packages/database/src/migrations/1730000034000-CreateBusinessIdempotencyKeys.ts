import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateBusinessIdempotencyKeys1730000034000 implements MigrationInterface {
  name = 'CreateBusinessIdempotencyKeys1730000034000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE business_idempotency_keys (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key varchar(255) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_business_idempotency_key UNIQUE (workspace_id, key)
      )
    `);
    await queryRunner.query(`ALTER TABLE business_idempotency_keys ENABLE ROW LEVEL SECURITY`);
    await queryRunner.query(`ALTER TABLE business_idempotency_keys FORCE ROW LEVEL SECURITY`);
    await queryRunner.query(`
      CREATE POLICY tenant_isolation ON business_idempotency_keys
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
          GRANT SELECT, INSERT, UPDATE, DELETE ON business_idempotency_keys TO adverse_app;
        END IF;
      END
      $$
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS business_idempotency_keys`);
  }
}
