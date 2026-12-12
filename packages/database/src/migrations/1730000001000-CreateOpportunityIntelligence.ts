import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateOpportunityIntelligence1730000001000 implements MigrationInterface {
  name = 'CreateOpportunityIntelligence1730000001000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN CREATE TYPE signal_type AS ENUM ('search_trend','keyword','social','forum','news','product_launch','dataset','competitor'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE search_intent AS ENUM ('informational','commercial','transactional','navigational'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE opportunity_status AS ENUM ('discovered','enriched','evaluated','approved','rejected','planned','deployed','monitored','archived'); EXCEPTION WHEN duplicate_object THEN null; END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE signal_sources (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key VARCHAR(80) NOT NULL,
        name VARCHAR(120) NOT NULL,
        type VARCHAR(60) NOT NULL,
        config JSONB NOT NULL DEFAULT '{}'::jsonb,
        is_enabled BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_signal_sources_workspace_key UNIQUE(workspace_id, key),
        CONSTRAINT uq_signal_sources_id_workspace UNIQUE(workspace_id, id)
      );

      CREATE TABLE topics (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        parent_id UUID,
        name VARCHAR(160) NOT NULL,
        slug VARCHAR(160) NOT NULL,
        taxonomy VARCHAR(80),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_topics_workspace_slug UNIQUE(workspace_id, slug),
        CONSTRAINT uq_topics_id_workspace UNIQUE(workspace_id, id),
        CONSTRAINT fk_topics_parent_same_workspace FOREIGN KEY (workspace_id, parent_id)
          REFERENCES topics(workspace_id, id) ON DELETE SET NULL
      );

      CREATE TABLE signals (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        source_id UUID,
        topic_id UUID,
        signal_type signal_type NOT NULL,
        title VARCHAR(255) NOT NULL,
        external_ref VARCHAR(255),
        observed_at TIMESTAMPTZ NOT NULL,
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_signals_id_workspace UNIQUE(workspace_id, id),
        CONSTRAINT fk_signals_source_same_workspace FOREIGN KEY (workspace_id, source_id)
          REFERENCES signal_sources(workspace_id, id) ON DELETE SET NULL,
        CONSTRAINT fk_signals_topic_same_workspace FOREIGN KEY (workspace_id, topic_id)
          REFERENCES topics(workspace_id, id) ON DELETE SET NULL
      );
      CREATE INDEX idx_signals_workspace_observed ON signals(workspace_id, observed_at DESC);
      CREATE INDEX idx_signals_topic ON signals(workspace_id, topic_id);

      CREATE TABLE keywords (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        topic_id UUID,
        term VARCHAR(255) NOT NULL,
        language VARCHAR(12) NOT NULL DEFAULT 'en',
        country VARCHAR(8) NOT NULL DEFAULT 'US',
        intent search_intent,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_keywords_workspace_term_market UNIQUE(workspace_id, term, language, country),
        CONSTRAINT uq_keywords_id_workspace UNIQUE(workspace_id, id),
        CONSTRAINT fk_keywords_topic_same_workspace FOREIGN KEY (workspace_id, topic_id)
          REFERENCES topics(workspace_id, id) ON DELETE SET NULL
      );
      CREATE INDEX idx_keywords_workspace_term ON keywords(workspace_id, term);

      CREATE TABLE keyword_metrics (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        keyword_id UUID NOT NULL,
        source VARCHAR(80) NOT NULL,
        observed_on DATE NOT NULL,
        search_volume INTEGER,
        difficulty NUMERIC(5,2),
        cpc NUMERIC(12,4),
        currency VARCHAR(8),
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_keyword_metrics_keyword_same_workspace FOREIGN KEY (workspace_id, keyword_id)
          REFERENCES keywords(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT uq_keyword_metrics_snapshot UNIQUE(workspace_id, keyword_id, source, observed_on)
      );
      CREATE INDEX idx_keyword_metrics_keyword_date ON keyword_metrics(keyword_id, observed_on DESC);

      CREATE TABLE keyword_clusters (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        topic_id UUID,
        name VARCHAR(160) NOT NULL,
        slug VARCHAR(160) NOT NULL,
        intent search_intent,
        language VARCHAR(12) NOT NULL DEFAULT 'en',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_keyword_clusters_workspace_slug UNIQUE(workspace_id, slug),
        CONSTRAINT uq_keyword_clusters_id_workspace UNIQUE(workspace_id, id),
        CONSTRAINT fk_keyword_clusters_topic_same_workspace FOREIGN KEY (workspace_id, topic_id)
          REFERENCES topics(workspace_id, id) ON DELETE SET NULL
      );

      CREATE TABLE keyword_cluster_items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        cluster_id UUID NOT NULL,
        keyword_id UUID NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_cluster_item_cluster_same_workspace FOREIGN KEY (workspace_id, cluster_id)
          REFERENCES keyword_clusters(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT fk_cluster_item_keyword_same_workspace FOREIGN KEY (workspace_id, keyword_id)
          REFERENCES keywords(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT uq_keyword_cluster_items UNIQUE(workspace_id, cluster_id, keyword_id)
      );
      CREATE INDEX idx_cluster_items_keyword ON keyword_cluster_items(keyword_id);

      CREATE TABLE opportunities (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        topic_id UUID,
        primary_cluster_id UUID,
        title VARCHAR(180) NOT NULL,
        slug VARCHAR(180) NOT NULL,
        summary TEXT,
        market VARCHAR(80),
        language VARCHAR(12) NOT NULL DEFAULT 'en',
        intent search_intent,
        recommended_asset_type VARCHAR(60),
        status opportunity_status NOT NULL DEFAULT 'discovered',
        current_score NUMERIC(5,2),
        confidence_score NUMERIC(5,2),
        approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
        approved_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_opportunities_workspace_slug UNIQUE(workspace_id, slug),
        CONSTRAINT uq_opportunities_id_workspace UNIQUE(workspace_id, id),
        CONSTRAINT fk_opportunities_topic_same_workspace FOREIGN KEY (workspace_id, topic_id)
          REFERENCES topics(workspace_id, id) ON DELETE SET NULL,
        CONSTRAINT fk_opportunities_cluster_same_workspace FOREIGN KEY (workspace_id, primary_cluster_id)
          REFERENCES keyword_clusters(workspace_id, id) ON DELETE SET NULL
      );
      CREATE INDEX idx_opportunities_workspace_status ON opportunities(workspace_id, status);
      CREATE INDEX idx_opportunities_score ON opportunities(workspace_id, current_score DESC NULLS LAST);

      CREATE TABLE opportunity_scores (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        opportunity_id UUID NOT NULL,
        model_version VARCHAR(60) NOT NULL,
        total_score NUMERIC(5,2) NOT NULL,
        demand_score NUMERIC(5,2) NOT NULL,
        monetization_score NUMERIC(5,2) NOT NULL,
        competition_score NUMERIC(5,2) NOT NULL,
        intent_score NUMERIC(5,2) NOT NULL,
        execution_score NUMERIC(5,2) NOT NULL,
        fit_score NUMERIC(5,2) NOT NULL,
        confidence_score NUMERIC(5,2),
        factors JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_opportunity_scores_same_workspace FOREIGN KEY (workspace_id, opportunity_id)
          REFERENCES opportunities(workspace_id, id) ON DELETE CASCADE
      );
      CREATE INDEX idx_opportunity_scores_opportunity ON opportunity_scores(opportunity_id, created_at DESC);

      CREATE TABLE opportunity_evidence (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        opportunity_id UUID NOT NULL,
        signal_id UUID,
        evidence_type VARCHAR(80) NOT NULL,
        title VARCHAR(255),
        source_url TEXT,
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_opportunity_evidence_opportunity_same_workspace FOREIGN KEY (workspace_id, opportunity_id)
          REFERENCES opportunities(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT fk_opportunity_evidence_signal_same_workspace FOREIGN KEY (workspace_id, signal_id)
          REFERENCES signals(workspace_id, id) ON DELETE SET NULL
      );
      CREATE INDEX idx_opportunity_evidence_opportunity ON opportunity_evidence(opportunity_id, created_at DESC);

      CREATE TABLE competitor_observations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        opportunity_id UUID NOT NULL,
        competitor VARCHAR(255) NOT NULL,
        competitor_url TEXT,
        observed_at TIMESTAMPTZ NOT NULL,
        metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_competitor_obs_opportunity_same_workspace FOREIGN KEY (workspace_id, opportunity_id)
          REFERENCES opportunities(workspace_id, id) ON DELETE CASCADE
      );
      CREATE INDEX idx_competitor_obs_opportunity ON competitor_observations(opportunity_id, observed_at DESC);

      CREATE TABLE opportunity_reviews (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        opportunity_id UUID NOT NULL,
        reviewer_id UUID REFERENCES users(id) ON DELETE SET NULL,
        decision VARCHAR(40) NOT NULL,
        notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_opportunity_reviews_opportunity_same_workspace FOREIGN KEY (workspace_id, opportunity_id)
          REFERENCES opportunities(workspace_id, id) ON DELETE CASCADE
      );
      CREATE INDEX idx_opportunity_reviews_opportunity ON opportunity_reviews(opportunity_id, created_at DESC);
    `);

    await this.applyRls(queryRunner);
  }

  private async applyRls(queryRunner: QueryRunner): Promise<void> {
    const tables = [
      'signal_sources','topics','signals','keywords','keyword_metrics','keyword_clusters',
      'keyword_cluster_items','opportunities','opportunity_scores','opportunity_evidence',
      'competitor_observations','opportunity_reviews'
    ];
    for (const table of tables) {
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
    await queryRunner.query(`
      DROP TABLE IF EXISTS opportunity_reviews CASCADE;
      DROP TABLE IF EXISTS competitor_observations CASCADE;
      DROP TABLE IF EXISTS opportunity_evidence CASCADE;
      DROP TABLE IF EXISTS opportunity_scores CASCADE;
      DROP TABLE IF EXISTS opportunities CASCADE;
      DROP TABLE IF EXISTS keyword_cluster_items CASCADE;
      DROP TABLE IF EXISTS keyword_clusters CASCADE;
      DROP TABLE IF EXISTS keyword_metrics CASCADE;
      DROP TABLE IF EXISTS keywords CASCADE;
      DROP TABLE IF EXISTS signals CASCADE;
      DROP TABLE IF EXISTS topics CASCADE;
      DROP TABLE IF EXISTS signal_sources CASCADE;
      DROP TYPE IF EXISTS opportunity_status;
      DROP TYPE IF EXISTS search_intent;
      DROP TYPE IF EXISTS signal_type;
    `);
  }
}
