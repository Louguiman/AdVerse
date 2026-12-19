import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAnalyticsReporting1730000019300 implements MigrationInterface {
  name = 'CreateAnalyticsReporting1730000019300';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE analytics_feed_kind_enum AS ENUM ('audience','acquisition','search','content','revenue','financial','ops'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE analytics_report_scope_enum AS ENUM ('asset','portfolio'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE analytics_report_snapshot_status_enum AS ENUM ('running','succeeded','failed'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE analytics_external_report_run_status_enum AS ENUM ('requested','running','adapter_pending','succeeded','failed'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`
      CREATE TABLE analytics_report_snapshots (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        request_key varchar(220) NOT NULL,
        scope analytics_report_scope_enum NOT NULL,
        asset_id uuid REFERENCES assets(id) ON DELETE CASCADE,
        portfolio_id uuid REFERENCES portfolios(id) ON DELETE CASCADE,
        feed_kind analytics_feed_kind_enum NOT NULL,
        window_start timestamptz NOT NULL,
        window_end timestamptz NOT NULL,
        filters jsonb NOT NULL DEFAULT '{}'::jsonb,
        data jsonb NOT NULL DEFAULT '{}'::jsonb,
        status analytics_report_snapshot_status_enum NOT NULL DEFAULT 'running',
        error_message text,
        generated_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, request_key)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_analytics_report_snapshots_scope ON analytics_report_snapshots (workspace_id, scope, feed_kind, window_start, window_end)`);
    await queryRunner.query(`
      CREATE TABLE analytics_external_report_runs (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        connection_id uuid NOT NULL REFERENCES analytics_connections(id) ON DELETE CASCADE,
        provider_key varchar(80) NOT NULL,
        feed_kind analytics_feed_kind_enum NOT NULL,
        window_start timestamptz NOT NULL,
        window_end timestamptz NOT NULL,
        status analytics_external_report_run_status_enum NOT NULL DEFAULT 'requested',
        records_count integer NOT NULL DEFAULT 0,
        payload jsonb NOT NULL DEFAULT '{}'::jsonb,
        error_message text,
        requested_at timestamptz NOT NULL DEFAULT now(),
        started_at timestamptz,
        finished_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, connection_id, provider_key, feed_kind, window_start, window_end)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_analytics_external_report_runs_window ON analytics_external_report_runs (workspace_id, feed_kind, window_start, window_end)`);
    await queryRunner.query(`
      DO $$
      DECLARE t text;
      BEGIN
        FOREACH t IN ARRAY ARRAY['analytics_report_snapshots','analytics_external_report_runs'] LOOP
          EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
          EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
          EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (workspace_id = NULLIF(current_setting(''app.workspace_id'', true), '''')::uuid) WITH CHECK (workspace_id = NULLIF(current_setting(''app.workspace_id'', true), '''')::uuid)', t);
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
            EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO adverse_app', t);
          END IF;
        END LOOP;
      END;
      $$
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_external_report_runs`);
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_report_snapshots`);
    await queryRunner.query(`DROP TYPE IF EXISTS analytics_external_report_run_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS analytics_report_snapshot_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS analytics_report_scope_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS analytics_feed_kind_enum`);
  }
}
