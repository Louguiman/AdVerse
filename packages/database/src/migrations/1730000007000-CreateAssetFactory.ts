import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAssetFactory1730000007000 implements MigrationInterface {
  name = 'CreateAssetFactory1730000007000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE assets ADD COLUMN IF NOT EXISTS opportunity_id UUID;
      ALTER TABLE assets ADD COLUMN IF NOT EXISTS theme_id UUID;
      ALTER TABLE assets ADD COLUMN IF NOT EXISTS site_config JSONB NOT NULL DEFAULT '{}'::jsonb;
      ALTER TABLE assets ADD COLUMN IF NOT EXISTS seo_config JSONB NOT NULL DEFAULT '{}'::jsonb;
      ALTER TABLE assets ADD COLUMN IF NOT EXISTS content_plan JSONB NOT NULL DEFAULT '{}'::jsonb;
      ALTER TABLE assets ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;
      DO $$ BEGIN
        ALTER TABLE assets ADD CONSTRAINT fk_assets_opportunity_same_workspace
          FOREIGN KEY (workspace_id, opportunity_id) REFERENCES opportunities(workspace_id, id) ON DELETE SET NULL;
      EXCEPTION WHEN duplicate_object THEN null; END $$;

      CREATE TABLE IF NOT EXISTS asset_themes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key VARCHAR(80) NOT NULL,
        name VARCHAR(160) NOT NULL,
        asset_type asset_type NOT NULL,
        tokens JSONB NOT NULL DEFAULT '{}'::jsonb,
        blueprint JSONB NOT NULL DEFAULT '{}'::jsonb,
        is_default BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_asset_themes_workspace_key UNIQUE(workspace_id, key),
        CONSTRAINT uq_asset_themes_id_workspace UNIQUE(workspace_id, id)
      );
      CREATE INDEX IF NOT EXISTS idx_asset_themes_workspace_type ON asset_themes(workspace_id, asset_type);

      DO $$ BEGIN
        ALTER TABLE assets ADD CONSTRAINT fk_assets_theme_same_workspace
          FOREIGN KEY (workspace_id, theme_id) REFERENCES asset_themes(workspace_id, id) ON DELETE SET NULL;
      EXCEPTION WHEN duplicate_object THEN null; END $$;

      CREATE TABLE IF NOT EXISTS asset_pages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        asset_id UUID NOT NULL,
        slug VARCHAR(160) NOT NULL,
        title VARCHAR(200) NOT NULL,
        page_type VARCHAR(60) NOT NULL DEFAULT 'page',
        status VARCHAR(30) NOT NULL DEFAULT 'draft',
        seo JSONB NOT NULL DEFAULT '{}'::jsonb,
        content JSONB NOT NULL DEFAULT '{}'::jsonb,
        sort_order INTEGER NOT NULL DEFAULT 0,
        published_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_asset_pages_asset_same_workspace FOREIGN KEY (workspace_id, asset_id)
          REFERENCES assets(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT uq_asset_pages_asset_slug UNIQUE(workspace_id, asset_id, slug)
      );
      CREATE INDEX IF NOT EXISTS idx_asset_pages_asset_sort ON asset_pages(workspace_id, asset_id, sort_order);

      CREATE TABLE IF NOT EXISTS asset_publications (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        asset_id UUID NOT NULL,
        config_version INTEGER NOT NULL,
        snapshot JSONB NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT false,
        published_by UUID REFERENCES users(id) ON DELETE SET NULL,
        published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_asset_publications_asset_same_workspace FOREIGN KEY (workspace_id, asset_id)
          REFERENCES assets(workspace_id, id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_asset_publications_asset_active ON asset_publications(workspace_id, asset_id, is_active);
      CREATE INDEX IF NOT EXISTS idx_asset_publications_workspace_published ON asset_publications(workspace_id, published_at DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS uq_asset_publications_one_active ON asset_publications(workspace_id, asset_id) WHERE is_active = true;

      CREATE OR REPLACE FUNCTION resolve_published_asset(p_hostname text)
      RETURNS jsonb
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = public
      AS $$
      DECLARE result jsonb;
      BEGIN
        PERFORM set_config('row_security', 'off', true);
        SELECT jsonb_build_object(
          'hostname', d.hostname,
          'workspaceId', d.workspace_id,
          'assetId', a.id,
          'slug', a.slug,
          'name', a.name,
          'type', a.type,
          'primaryLocale', a.primary_locale,
          'siteConfig', a.site_config,
          'seoConfig', a.seo_config,
          'contentPlan', a.content_plan,
          'theme', CASE WHEN t.id IS NULL THEN NULL ELSE jsonb_build_object('key', t.key,'name',t.name,'tokens',t.tokens,'blueprint',t.blueprint) END,
          'publication', jsonb_build_object('id', p.id,'configVersion',p.config_version,'snapshot',p.snapshot,'publishedAt',p.published_at),
          'pages', COALESCE((SELECT jsonb_agg(jsonb_build_object('slug', pg.slug,'title',pg.title,'pageType',pg.page_type,'seo',pg.seo,'content',pg.content,'sortOrder',pg.sort_order) ORDER BY pg.sort_order, pg.created_at) FROM asset_pages pg WHERE pg.workspace_id=a.workspace_id AND pg.asset_id=a.id AND pg.status='published'), '[]'::jsonb)
        ) INTO result
        FROM domains d
        JOIN assets a ON a.workspace_id=d.workspace_id AND a.id=d.asset_id
        LEFT JOIN asset_themes t ON t.workspace_id=a.workspace_id AND t.id=a.theme_id
        JOIN LATERAL (
          SELECT * FROM asset_publications ap WHERE ap.workspace_id=a.workspace_id AND ap.asset_id=a.id AND ap.is_active=true ORDER BY ap.published_at DESC LIMIT 1
        ) p ON true
        WHERE d.hostname = lower(p_hostname) AND d.verification_status='verified'
        LIMIT 1;
        RETURN result;
      END;
      $$;

      ALTER TABLE asset_themes ENABLE ROW LEVEL SECURITY; ALTER TABLE asset_themes FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS asset_themes_workspace_isolation ON asset_themes;
      CREATE POLICY asset_themes_workspace_isolation ON asset_themes
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);

      ALTER TABLE asset_pages ENABLE ROW LEVEL SECURITY; ALTER TABLE asset_pages FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS asset_pages_workspace_isolation ON asset_pages;
      CREATE POLICY asset_pages_workspace_isolation ON asset_pages
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);

      ALTER TABLE asset_publications ENABLE ROW LEVEL SECURITY; ALTER TABLE asset_publications FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS asset_publications_workspace_isolation ON asset_publications;
      CREATE POLICY asset_publications_workspace_isolation ON asset_publications
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS asset_publications CASCADE;
      DROP TABLE IF EXISTS asset_pages CASCADE;
      ALTER TABLE assets DROP CONSTRAINT IF EXISTS fk_assets_theme_same_workspace;
      DROP TABLE IF EXISTS asset_themes CASCADE;
      ALTER TABLE assets DROP CONSTRAINT IF EXISTS fk_assets_opportunity_same_workspace;
      ALTER TABLE assets DROP COLUMN IF EXISTS published_at;
      ALTER TABLE assets DROP COLUMN IF EXISTS content_plan;
      ALTER TABLE assets DROP COLUMN IF EXISTS seo_config;
      ALTER TABLE assets DROP COLUMN IF EXISTS site_config;
      ALTER TABLE assets DROP COLUMN IF EXISTS theme_id;
      ALTER TABLE assets DROP COLUMN IF EXISTS opportunity_id;
    `);
  }
}
