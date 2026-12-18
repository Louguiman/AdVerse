import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMonetizationSyncRuns1730000017500 implements MigrationInterface {
  name = 'CreateMonetizationSyncRuns1730000017500';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE monetization_sync_run_status_enum AS ENUM ('requested','running','succeeded','failed')`);
    await queryRunner.query(`
      CREATE TABLE monetization_sync_runs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        provider_account_id uuid NOT NULL,
        provider_key varchar(80) NOT NULL,
        idempotency_key varchar(200) NOT NULL,
        window_start timestamptz NOT NULL,
        window_end timestamptz NOT NULL,
        status monetization_sync_run_status_enum NOT NULL DEFAULT 'requested',
        last_cursor_at timestamptz NULL,
        events_received integer NOT NULL DEFAULT 0,
        events_ingested integer NOT NULL DEFAULT 0,
        events_deduped integer NOT NULL DEFAULT 0,
        error_message text NULL,
        requested_by uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        requested_event_id uuid NULL,
        started_at timestamptz NULL,
        finished_at timestamptz NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_monetization_sync_runs_provider_account FOREIGN KEY (workspace_id, provider_account_id)
          REFERENCES monetization_provider_accounts(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT chk_monetization_sync_runs_window CHECK (window_end > window_start)
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_monetization_sync_runs_id_workspace ON monetization_sync_runs(workspace_id, id)`);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_monetization_sync_runs_workspace_key ON monetization_sync_runs(workspace_id, idempotency_key)`);
    await queryRunner.query(`CREATE INDEX idx_monetization_sync_runs_workspace_account ON monetization_sync_runs(workspace_id, provider_account_id, created_at DESC)`);
    await queryRunner.query(`ALTER TABLE monetization_sync_runs ENABLE ROW LEVEL SECURITY`);
    await queryRunner.query(`ALTER TABLE monetization_sync_runs FORCE ROW LEVEL SECURITY`);
    await queryRunner.query(`CREATE POLICY monetization_sync_runs_workspace_isolation ON monetization_sync_runs
      USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
      WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)`);
    await queryRunner.query(`DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
        EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON monetization_sync_runs TO adverse_app';
      END IF;
    END $$;`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP POLICY IF EXISTS monetization_sync_runs_workspace_isolation ON monetization_sync_runs`);
    await queryRunner.query(`DROP TABLE IF EXISTS monetization_sync_runs`);
    await queryRunner.query(`DROP TYPE IF EXISTS monetization_sync_run_status_enum`);
  }
}
