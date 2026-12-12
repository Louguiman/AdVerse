import { MigrationInterface, QueryRunner } from 'typeorm';

export class HardenOpportunityIntelligence1730000002000 implements MigrationInterface {
  name = 'HardenOpportunityIntelligence1730000002000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE opportunity_scores
        ADD COLUMN IF NOT EXISTS scoring_version VARCHAR(30) NOT NULL DEFAULT '1.0.0',
        ADD COLUMN IF NOT EXISTS risk_level VARCHAR(20) NOT NULL DEFAULT 'unassessed',
        ADD COLUMN IF NOT EXISTS explanations JSONB NOT NULL DEFAULT '{}'::jsonb,
        ADD COLUMN IF NOT EXISTS inputs JSONB NOT NULL DEFAULT '{}'::jsonb;

      ALTER TABLE opportunity_evidence
        ADD COLUMN IF NOT EXISTS source_name VARCHAR(180),
        ADD COLUMN IF NOT EXISTS excerpt TEXT,
        ADD COLUMN IF NOT EXISTS content_hash VARCHAR(128),
        ADD COLUMN IF NOT EXISTS verification_status VARCHAR(20) NOT NULL DEFAULT 'unverified',
        ADD COLUMN IF NOT EXISTS observed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

      ALTER TABLE opportunity_reviews
        ADD COLUMN IF NOT EXISTS score_snapshot_id UUID,
        ADD COLUMN IF NOT EXISTS conditions JSONB NOT NULL DEFAULT '{}'::jsonb;

      ALTER TABLE competitor_observations
        ADD COLUMN IF NOT EXISTS competitor_type VARCHAR(50) NOT NULL DEFAULT 'unknown',
        ADD COLUMN IF NOT EXISTS page_url TEXT,
        ADD COLUMN IF NOT EXISTS estimated_traffic BIGINT,
        ADD COLUMN IF NOT EXISTS content_depth_score SMALLINT,
        ADD COLUMN IF NOT EXISTS observed_features JSONB NOT NULL DEFAULT '[]'::jsonb;

      ALTER TABLE opportunities
        ADD COLUMN IF NOT EXISTS proposition TEXT,
        ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS estimated_build_cost NUMERIC(18,2),
        ADD COLUMN IF NOT EXISTS estimated_monthly_operating_cost NUMERIC(18,2),
        ADD COLUMN IF NOT EXISTS currency_code VARCHAR(3);

      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_opportunity_scores_range') THEN
          ALTER TABLE opportunity_scores ADD CONSTRAINT chk_opportunity_scores_range CHECK (
            total_score >= 0 AND total_score <= 100 AND
            demand_score >= 0 AND demand_score <= 100 AND
            monetization_score >= 0 AND monetization_score <= 100 AND
            competition_score >= 0 AND competition_score <= 100 AND
            intent_score >= 0 AND intent_score <= 100 AND
            execution_score >= 0 AND execution_score <= 100 AND
            fit_score >= 0 AND fit_score <= 100 AND
            (confidence_score IS NULL OR (confidence_score >= 0 AND confidence_score <= 100))
          );
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS opportunity_signals (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        opportunity_id UUID NOT NULL,
        signal_id UUID NOT NULL,
        relationship VARCHAR(40) NOT NULL DEFAULT 'supporting',
        explanation TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_opportunity_signal UNIQUE(workspace_id, opportunity_id, signal_id),
        CONSTRAINT fk_opportunity_signal_opportunity FOREIGN KEY (workspace_id, opportunity_id)
          REFERENCES opportunities(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT fk_opportunity_signal_signal FOREIGN KEY (workspace_id, signal_id)
          REFERENCES signals(workspace_id, id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_opportunity_signals_opportunity ON opportunity_signals(opportunity_id);

      CREATE TABLE IF NOT EXISTS market_estimates (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        opportunity_id UUID NOT NULL,
        metric_key VARCHAR(80) NOT NULL,
        value NUMERIC(20,4) NOT NULL,
        unit VARCHAR(30) NOT NULL,
        currency_code VARCHAR(3),
        scenario VARCHAR(20) NOT NULL,
        assumptions JSONB NOT NULL DEFAULT '{}'::jsonb,
        source_evidence_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_market_estimate_opportunity FOREIGN KEY (workspace_id, opportunity_id)
          REFERENCES opportunities(workspace_id, id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_market_estimate_history ON market_estimates(workspace_id, opportunity_id, created_at DESC);
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_opportunity_score_id_workspace') THEN
          ALTER TABLE opportunity_scores ADD CONSTRAINT uq_opportunity_score_id_workspace UNIQUE (workspace_id, id);
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_opportunity_review_score_snapshot') THEN
          ALTER TABLE opportunity_reviews
            ADD CONSTRAINT fk_opportunity_review_score_snapshot
            FOREIGN KEY (workspace_id, score_snapshot_id)
            REFERENCES opportunity_scores(workspace_id, id) ON DELETE SET NULL;
        END IF;
      END $$;
      CREATE INDEX IF NOT EXISTS idx_opportunity_evidence_type ON opportunity_evidence(workspace_id, opportunity_id, evidence_type);
      CREATE INDEX IF NOT EXISTS idx_competitor_obs_workspace ON competitor_observations(workspace_id, opportunity_id);
    `);

    for (const table of ['opportunity_signals', 'market_estimates']) {
      await queryRunner.query(`
        ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE ${table} FORCE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS ${table}_workspace_isolation ON ${table};
        CREATE POLICY ${table}_workspace_isolation ON ${table}
          USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
          WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS market_estimates CASCADE; DROP TABLE IF EXISTS opportunity_signals CASCADE;`);
    // column drops omitted intentionally (additive hardening)
  }
}
