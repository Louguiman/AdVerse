import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAnalyticsIntelligence1730000019400 implements MigrationInterface {
  name = 'CreateAnalyticsIntelligence1730000019400';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE asset_performance_lifecycle_enum AS ENUM ('discover','build','grow','mature','refresh','decline'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE analytics_score_status_enum AS ENUM ('active','stale'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE analytics_insight_kind_enum AS ENUM ('anomaly','refresh_candidate','lifecycle_change','forecast'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE analytics_insight_status_enum AS ENUM ('open','investigating','resolved','dismissed'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE analytics_forecast_scenario_enum AS ENUM ('conservative','base','optimistic'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE analytics_forecast_status_enum AS ENUM ('active','outcome_recorded'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`
      CREATE TABLE asset_performance_scores (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
        version integer NOT NULL CHECK (version > 0),
        score numeric(5,2) NOT NULL DEFAULT 0,
        confidence numeric(5,4) NOT NULL DEFAULT 0,
        data_completeness numeric(5,4) NOT NULL DEFAULT 0,
        lifecycle asset_performance_lifecycle_enum NOT NULL DEFAULT 'discover',
        components jsonb NOT NULL DEFAULT '{}'::jsonb,
        evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
        status analytics_score_status_enum NOT NULL DEFAULT 'active',
        computed_at timestamptz NOT NULL DEFAULT now(),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, asset_id, version)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_asset_performance_scores_latest ON asset_performance_scores (workspace_id, asset_id, status, computed_at DESC)`);
    await queryRunner.query(`
      CREATE TABLE analytics_insights (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        insight_key varchar(180) NOT NULL,
        asset_id uuid REFERENCES assets(id) ON DELETE CASCADE,
        kind analytics_insight_kind_enum NOT NULL,
        status analytics_insight_status_enum NOT NULL DEFAULT 'open',
        severity varchar(20) NOT NULL DEFAULT 'info',
        title varchar(160) NOT NULL,
        summary text NOT NULL,
        metric_key varchar(80),
        evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        detected_at timestamptz NOT NULL DEFAULT now(),
        resolved_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, insight_key)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_analytics_insights_status ON analytics_insights (workspace_id, status, kind, detected_at DESC)`);
    await queryRunner.query(`
      CREATE TABLE analytics_investigations (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        insight_id uuid NOT NULL REFERENCES analytics_insights(id) ON DELETE CASCADE,
        status varchar(20) NOT NULL DEFAULT 'open',
        owner_id uuid,
        notes jsonb NOT NULL DEFAULT '[]'::jsonb,
        outcome text,
        opened_at timestamptz NOT NULL DEFAULT now(),
        closed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, insight_id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE analytics_forecasts (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        forecast_key varchar(180) NOT NULL,
        asset_id uuid REFERENCES assets(id) ON DELETE CASCADE,
        metric_key varchar(80) NOT NULL,
        scenario analytics_forecast_scenario_enum NOT NULL,
        horizon_days integer NOT NULL CHECK (horizon_days > 0),
        value numeric(24,6) NOT NULL DEFAULT 0,
        lower_bound numeric(24,6) NOT NULL DEFAULT 0,
        upper_bound numeric(24,6) NOT NULL DEFAULT 0,
        assumptions jsonb NOT NULL DEFAULT '{}'::jsonb,
        status analytics_forecast_status_enum NOT NULL DEFAULT 'active',
        generated_at timestamptz NOT NULL DEFAULT now(),
        actual_value numeric(24,6),
        outcome_recorded_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, forecast_key)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_analytics_forecasts_metric ON analytics_forecasts (workspace_id, metric_key, scenario, generated_at DESC)`);
    await queryRunner.query(`
      DO $$
      DECLARE t text;
      BEGIN
        FOREACH t IN ARRAY ARRAY['asset_performance_scores','analytics_insights','analytics_investigations','analytics_forecasts'] LOOP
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
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_forecasts`);
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_investigations`);
    await queryRunner.query(`DROP TABLE IF EXISTS analytics_insights`);
    await queryRunner.query(`DROP TABLE IF EXISTS asset_performance_scores`);
    await queryRunner.query(`DROP TYPE IF EXISTS analytics_forecast_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS analytics_forecast_scenario_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS analytics_insight_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS analytics_insight_kind_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS analytics_score_status_enum`);
    await queryRunner.query(`DROP TYPE IF EXISTS asset_performance_lifecycle_enum`);
  }
}
