import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAnalyticsIngestionRuntime1730000019200 implements MigrationInterface {
  name = 'CreateAnalyticsIngestionRuntime1730000019200';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE analytics_collector_rate_limits (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        source_id uuid NOT NULL REFERENCES analytics_sources(id) ON DELETE CASCADE,
        window_start timestamptz NOT NULL,
        event_count integer NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, source_id, window_start)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE analytics_aggregates (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        stream_id uuid NOT NULL REFERENCES analytics_streams(id) ON DELETE CASCADE,
        metric_key varchar(80) NOT NULL,
        dimension_key varchar(180) NOT NULL DEFAULT 'all',
        bucket_start timestamptz NOT NULL,
        value numeric(24,6) NOT NULL DEFAULT 0,
        events_count integer NOT NULL DEFAULT 0,
        currency varchar(8) NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, stream_id, metric_key, dimension_key, bucket_start, currency)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_analytics_aggregates_window ON analytics_aggregates (workspace_id, stream_id, metric_key, bucket_start)`);
    await queryRunner.query(`
      DO $$
      DECLARE t text;
      BEGIN
        FOREACH t IN ARRAY ARRAY['analytics_collector_rate_limits','analytics_aggregates'] LOOP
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
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_aggregates`);
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_collector_rate_limits`);
  }
}
