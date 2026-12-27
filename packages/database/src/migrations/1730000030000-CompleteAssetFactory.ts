import { MigrationInterface, QueryRunner } from 'typeorm';

const PREVIOUS_RESOLVER_SQL = `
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
          'pages', COALESCE((SELECT jsonb_agg(jsonb_build_object('slug', pg.slug,'title',pg.title,'pageType',pg.page_type,'seo',pg.seo,'content',pg.content,'sortOrder',pg.sort_order) ORDER BY pg.sort_order, pg.created_at) FROM asset_pages pg WHERE pg.workspace_id=a.workspace_id AND pg.asset_id=a.id AND pg.status='published'), '[]'::jsonb),
          'monetization', jsonb_build_object(
            'placements', COALESCE((
              SELECT jsonb_agg(p ORDER BY created_at DESC) FROM (
                SELECT jsonb_build_object(
                  'key', mp.key,
                  'provider', mp.provider_key,
                  'slot', mp.slot,
                  'format', mp.format,
                  'position', mp.position,
                  'enabled', true,
                  'requiresConsent', mp.requires_consent,
                  'policyStatus', mp.policy_status,
                  'reportingUnit', COALESCE(mp.reporting_unit, mp.key)
                ) AS p, mp.created_at
                FROM monetization_placements mp
                WHERE mp.workspace_id = a.workspace_id
                  AND mp.asset_id = a.id
                  AND mp.deleted_at IS NULL
                  AND mp.status = 'active'
                  AND mp.policy_status <> 'blocked'
                  AND mp.slot <> ''
                UNION ALL
                SELECT jsonb_build_object(
                  'key', mc.key,
                  'provider', COALESCE(mc.provider_key, cfg.config->>'provider'),
                  'slot', cfg.config->>'slot',
                  'format', COALESCE(cfg.config->>'format', 'banner'),
                  'position', COALESCE(cfg.config->>'position', 'inline'),
                  'enabled', true,
                  'requiresConsent', COALESCE((cfg.config->>'requiresConsent')::boolean, true),
                  'policyStatus', 'unknown',
                  'reportingUnit', COALESCE(cfg.config->>'reportingUnit', mc.key)
                ) AS p, cfg.created_at
                FROM monetization_channels mc
                JOIN LATERAL (
                  SELECT c.config, c.created_at
                  FROM monetization_channel_configurations c
                  WHERE c.workspace_id = mc.workspace_id AND c.channel_id = mc.id
                  ORDER BY c.version DESC, c.created_at DESC
                  LIMIT 1
                ) cfg ON true
                WHERE mc.workspace_id = a.workspace_id
                  AND mc.asset_id = a.id
                  AND mc.deleted_at IS NULL
                  AND mc.status = 'active'
                  AND mc.kind = 'ads'
                  AND COALESCE(cfg.config->>'slot', '') <> ''
                  AND NOT EXISTS (
                    SELECT 1 FROM monetization_placements mp2
                    WHERE mp2.workspace_id = mc.workspace_id AND mp2.channel_id = mc.id AND mp2.deleted_at IS NULL
                  )
              ) s
            ), '[]'::jsonb),
            'affiliate', jsonb_build_object(
              'defaultDisclosure', 'Advertising disclosure: some links on this site are affiliate links.',
              'links', COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                  'token', al.token,
                  'disclosureText', al.disclosure_text,
                  'requiresDisclosure', al.requires_disclosure,
                  'rel', al.rel
                ) ORDER BY al.created_at)
                FROM affiliate_links al
                WHERE al.workspace_id = a.workspace_id
                  AND al.asset_id = a.id
                  AND al.deleted_at IS NULL
                  AND al.status = 'active'
              ), '[]'::jsonb)
            )
          )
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
      $$
    `;

export class CompleteAssetFactory1730000030000 implements MigrationInterface {
  name = 'CompleteAssetFactory1730000030000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_domains_workspace_id ON domains(workspace_id, id);
      CREATE UNIQUE INDEX IF NOT EXISTS uq_asset_pages_workspace_id ON asset_pages(workspace_id, id);
      CREATE UNIQUE INDEX IF NOT EXISTS uq_asset_publications_workspace_id ON asset_publications(workspace_id, id);

      CREATE TABLE IF NOT EXISTS asset_templates (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        key VARCHAR(80) NOT NULL,
        name VARCHAR(160) NOT NULL,
        asset_type asset_type NOT NULL,
        description TEXT,
        capabilities JSONB NOT NULL DEFAULT '[]'::jsonb,
        block_schemas JSONB NOT NULL DEFAULT '[]'::jsonb,
        is_default BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_asset_templates_workspace_key UNIQUE(workspace_id, key),
        CONSTRAINT uq_asset_templates_id_workspace UNIQUE(workspace_id, id)
      );
      CREATE INDEX IF NOT EXISTS idx_asset_templates_workspace_type ON asset_templates(workspace_id, asset_type);

      CREATE TABLE IF NOT EXISTS asset_capabilities (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        template_id UUID NOT NULL,
        key VARCHAR(80) NOT NULL,
        enabled BOOLEAN NOT NULL DEFAULT true,
        config JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_asset_capabilities_template_same_workspace FOREIGN KEY (workspace_id, template_id)
          REFERENCES asset_templates(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT uq_asset_capabilities_template_key UNIQUE(workspace_id, template_id, key),
        CONSTRAINT uq_asset_capabilities_id_workspace UNIQUE(workspace_id, id)
      );
      CREATE INDEX IF NOT EXISTS idx_asset_capabilities_template ON asset_capabilities(workspace_id, template_id);

      ALTER TABLE assets ADD COLUMN IF NOT EXISTS template_id UUID;
      ALTER TABLE assets ADD COLUMN IF NOT EXISTS factory_status VARCHAR(40) NOT NULL DEFAULT 'draft';
      ALTER TABLE assets ADD COLUMN IF NOT EXISTS factory_status_updated_at TIMESTAMPTZ;
      DO $$ BEGIN
        ALTER TABLE assets ADD CONSTRAINT fk_assets_template_same_workspace
          FOREIGN KEY (workspace_id, template_id) REFERENCES asset_templates(workspace_id, id) ON DELETE SET NULL;
      EXCEPTION WHEN duplicate_object THEN null; END $$;
      CREATE INDEX IF NOT EXISTS idx_assets_workspace_factory_status ON assets(workspace_id, factory_status);

      CREATE TABLE IF NOT EXISTS asset_content_items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        asset_id UUID NOT NULL,
        page_id UUID,
        key VARCHAR(120) NOT NULL,
        title VARCHAR(200) NOT NULL,
        body TEXT NOT NULL DEFAULT '',
        status VARCHAR(30) NOT NULL DEFAULT 'draft',
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_asset_content_items_asset_same_workspace FOREIGN KEY (workspace_id, asset_id)
          REFERENCES assets(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT fk_asset_content_items_page_same_workspace FOREIGN KEY (workspace_id, page_id)
          REFERENCES asset_pages(workspace_id, id) ON DELETE SET NULL,
        CONSTRAINT uq_asset_content_items_asset_key UNIQUE(workspace_id, asset_id, key),
        CONSTRAINT uq_asset_content_items_id_workspace UNIQUE(workspace_id, id)
      );
      CREATE INDEX IF NOT EXISTS idx_asset_content_items_asset_status ON asset_content_items(workspace_id, asset_id, status);

      CREATE TABLE IF NOT EXISTS asset_media_assets (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        asset_id UUID NOT NULL,
        key VARCHAR(120) NOT NULL,
        provider VARCHAR(40) NOT NULL DEFAULT 'object',
        object_key TEXT NOT NULL,
        cdn_url TEXT,
        mime_type VARCHAR(120) NOT NULL,
        byte_size BIGINT NOT NULL DEFAULT 0,
        width INTEGER,
        height INTEGER,
        status VARCHAR(30) NOT NULL DEFAULT 'pending',
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_asset_media_assets_asset_same_workspace FOREIGN KEY (workspace_id, asset_id)
          REFERENCES assets(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT uq_asset_media_assets_asset_key UNIQUE(workspace_id, asset_id, key),
        CONSTRAINT uq_asset_media_assets_id_workspace UNIQUE(workspace_id, id)
      );
      CREATE INDEX IF NOT EXISTS idx_asset_media_assets_asset_status ON asset_media_assets(workspace_id, asset_id, status);

      CREATE TABLE IF NOT EXISTS asset_seo_records (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        asset_id UUID NOT NULL,
        page_id UUID NOT NULL,
        version INTEGER NOT NULL,
        title VARCHAR(200),
        description TEXT,
        canonical_url TEXT,
        robots VARCHAR(80),
        structured_data JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_asset_seo_records_asset_same_workspace FOREIGN KEY (workspace_id, asset_id)
          REFERENCES assets(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT fk_asset_seo_records_page_same_workspace FOREIGN KEY (workspace_id, page_id)
          REFERENCES asset_pages(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT uq_asset_seo_records_version UNIQUE(workspace_id, asset_id, page_id, version),
        CONSTRAINT uq_asset_seo_records_id_workspace UNIQUE(workspace_id, id)
      );
      CREATE INDEX IF NOT EXISTS idx_asset_seo_records_asset_page ON asset_seo_records(workspace_id, asset_id, page_id, version DESC);

      CREATE TABLE IF NOT EXISTS asset_quality_checks (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        asset_id UUID NOT NULL,
        check_key VARCHAR(80) NOT NULL,
        category VARCHAR(40) NOT NULL,
        status VARCHAR(20) NOT NULL,
        severity VARCHAR(20) NOT NULL DEFAULT 'blocking',
        message TEXT,
        details JSONB NOT NULL DEFAULT '{}'::jsonb,
        checked_by UUID REFERENCES users(id) ON DELETE SET NULL,
        checked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_asset_quality_checks_asset_same_workspace FOREIGN KEY (workspace_id, asset_id)
          REFERENCES assets(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT uq_asset_quality_checks_key UNIQUE(workspace_id, asset_id, check_key),
        CONSTRAINT uq_asset_quality_checks_id_workspace UNIQUE(workspace_id, id)
      );
      CREATE INDEX IF NOT EXISTS idx_asset_quality_checks_asset_status ON asset_quality_checks(workspace_id, asset_id, status);

      CREATE TABLE IF NOT EXISTS asset_builds (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        asset_id UUID NOT NULL,
        publication_id UUID NOT NULL,
        version INTEGER NOT NULL,
        status VARCHAR(30) NOT NULL DEFAULT 'succeeded',
        artifact JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_asset_builds_asset_same_workspace FOREIGN KEY (workspace_id, asset_id)
          REFERENCES assets(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT fk_asset_builds_publication_same_workspace FOREIGN KEY (workspace_id, publication_id)
          REFERENCES asset_publications(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT uq_asset_builds_version UNIQUE(workspace_id, asset_id, version),
        CONSTRAINT uq_asset_builds_id_workspace UNIQUE(workspace_id, id)
      );
      CREATE INDEX IF NOT EXISTS idx_asset_builds_asset_created ON asset_builds(workspace_id, asset_id, created_at DESC);

      ALTER TABLE deployments ADD COLUMN IF NOT EXISTS publication_id UUID;
      ALTER TABLE deployments ADD COLUMN IF NOT EXISTS domain_id UUID;
      ALTER TABLE deployments ADD COLUMN IF NOT EXISTS health_status VARCHAR(30);
      ALTER TABLE deployments ADD COLUMN IF NOT EXISTS finished_at TIMESTAMPTZ;
      ALTER TABLE deployments ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(id) ON DELETE SET NULL;
      DO $$ BEGIN
        ALTER TABLE deployments ADD CONSTRAINT fk_deployments_publication_same_workspace
          FOREIGN KEY (workspace_id, publication_id) REFERENCES asset_publications(workspace_id, id) ON DELETE SET NULL;
      EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN
        ALTER TABLE deployments ADD CONSTRAINT fk_deployments_domain_same_workspace
          FOREIGN KEY (workspace_id, domain_id) REFERENCES domains(workspace_id, id) ON DELETE SET NULL;
      EXCEPTION WHEN duplicate_object THEN null; END $$;
      CREATE INDEX IF NOT EXISTS idx_deployments_asset_environment ON deployments(workspace_id, asset_id, environment, created_at DESC);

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
          'template', CASE WHEN tpl.id IS NULL THEN NULL ELSE jsonb_build_object('key', tpl.key,'name',tpl.name,'capabilities',tpl.capabilities,'blockSchemas',tpl.block_schemas) END,
          'capabilities', COALESCE((SELECT jsonb_agg(jsonb_build_object('key', cap.key,'enabled',cap.enabled,'config',cap.config)) FROM asset_capabilities cap WHERE cap.workspace_id=a.workspace_id AND cap.template_id=tpl.id AND cap.enabled=true), '[]'::jsonb),
          'theme', CASE WHEN t.id IS NULL THEN NULL ELSE jsonb_build_object('key', t.key,'name',t.name,'tokens',t.tokens,'blueprint',t.blueprint) END,
          'media', COALESCE((SELECT jsonb_agg(jsonb_build_object('key', m.key,'provider',m.provider,'objectKey',m.object_key,'cdnUrl',m.cdn_url,'mimeType',m.mime_type,'byteSize',m.byte_size,'width',m.width,'height',m.height,'status',m.status,'metadata',m.metadata)) FROM asset_media_assets m WHERE m.workspace_id=a.workspace_id AND m.asset_id=a.id AND m.status='ready'), '[]'::jsonb),
          'seoRecords', COALESCE((SELECT jsonb_agg(jsonb_build_object('version', seo.version,'title',seo.title,'description',seo.description,'canonicalUrl',seo.canonical_url,'robots',seo.robots,'structuredData',seo.structured_data) ORDER BY seo.page_id, seo.version DESC) FROM asset_seo_records seo WHERE seo.workspace_id=a.workspace_id AND seo.asset_id=a.id), '[]'::jsonb),
          'publication', jsonb_build_object('id', p.id,'configVersion',p.config_version,'snapshot',p.snapshot,'publishedAt',p.published_at),
          'pages', COALESCE((SELECT jsonb_agg(jsonb_build_object('slug', pg.slug,'title',pg.title,'pageType',pg.page_type,'seo',pg.seo,'content',pg.content,'sortOrder',pg.sort_order,'seoRecords',COALESCE((SELECT jsonb_agg(jsonb_build_object('version', pseo.version,'title',pseo.title,'description',pseo.description,'canonicalUrl',pseo.canonical_url,'robots',pseo.robots,'structuredData',pseo.structured_data) ORDER BY pseo.version DESC) FROM asset_seo_records pseo WHERE pseo.workspace_id=a.workspace_id AND pseo.asset_id=a.id AND pseo.page_id=pg.id), '[]'::jsonb)) ORDER BY pg.sort_order, pg.created_at) FROM asset_pages pg WHERE pg.workspace_id=a.workspace_id AND pg.asset_id=a.id AND pg.status='published'), '[]'::jsonb),
          'monetization', jsonb_build_object(
            'placements', COALESCE((
              SELECT jsonb_agg(p ORDER BY created_at DESC) FROM (
                SELECT jsonb_build_object(
                  'key', mp.key,
                  'provider', mp.provider_key,
                  'slot', mp.slot,
                  'format', mp.format,
                  'position', mp.position,
                  'enabled', true,
                  'requiresConsent', mp.requires_consent,
                  'policyStatus', mp.policy_status,
                  'reportingUnit', COALESCE(mp.reporting_unit, mp.key)
                ) AS p, mp.created_at
                FROM monetization_placements mp
                WHERE mp.workspace_id = a.workspace_id
                  AND mp.asset_id = a.id
                  AND mp.deleted_at IS NULL
                  AND mp.status = 'active'
                  AND mp.policy_status <> 'blocked'
                  AND mp.slot <> ''
                UNION ALL
                SELECT jsonb_build_object(
                  'key', mc.key,
                  'provider', COALESCE(mc.provider_key, cfg.config->>'provider'),
                  'slot', cfg.config->>'slot',
                  'format', COALESCE(cfg.config->>'format', 'banner'),
                  'position', COALESCE(cfg.config->>'position', 'inline'),
                  'enabled', true,
                  'requiresConsent', COALESCE((cfg.config->>'requiresConsent')::boolean, true),
                  'policyStatus', 'unknown',
                  'reportingUnit', COALESCE(cfg.config->>'reportingUnit', mc.key)
                ) AS p, cfg.created_at
                FROM monetization_channels mc
                JOIN LATERAL (
                  SELECT c.config, c.created_at
                  FROM monetization_channel_configurations c
                  WHERE c.workspace_id = mc.workspace_id AND c.channel_id = mc.id
                  ORDER BY c.version DESC, c.created_at DESC
                  LIMIT 1
                ) cfg ON true
                WHERE mc.workspace_id = a.workspace_id
                  AND mc.asset_id = a.id
                  AND mc.deleted_at IS NULL
                  AND mc.status = 'active'
                  AND mc.kind = 'ads'
                  AND COALESCE(cfg.config->>'slot', '') <> ''
                  AND NOT EXISTS (
                    SELECT 1 FROM monetization_placements mp2
                    WHERE mp2.workspace_id = mc.workspace_id AND mp2.channel_id = mc.id AND mp2.deleted_at IS NULL
                  )
              ) s
            ), '[]'::jsonb),
            'affiliate', jsonb_build_object(
              'defaultDisclosure', 'Advertising disclosure: some links on this site are affiliate links.',
              'links', COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                  'token', al.token,
                  'disclosureText', al.disclosure_text,
                  'requiresDisclosure', al.requires_disclosure,
                  'rel', al.rel
                ) ORDER BY al.created_at)
                FROM affiliate_links al
                WHERE al.workspace_id = a.workspace_id
                  AND al.asset_id = a.id
                  AND al.deleted_at IS NULL
                  AND al.status = 'active'
              ), '[]'::jsonb)
            )
          )
        ) INTO result
        FROM domains d
        JOIN assets a ON a.workspace_id=d.workspace_id AND a.id=d.asset_id
        LEFT JOIN asset_templates tpl ON tpl.workspace_id=a.workspace_id AND tpl.id=a.template_id
        LEFT JOIN asset_themes t ON t.workspace_id=a.workspace_id AND t.id=a.theme_id
        JOIN LATERAL (
          SELECT * FROM asset_publications ap WHERE ap.workspace_id=a.workspace_id AND ap.asset_id=a.id AND ap.is_active=true ORDER BY ap.published_at DESC LIMIT 1
        ) p ON true
        WHERE d.hostname = lower(p_hostname) AND d.verification_status='verified'
        LIMIT 1;
        RETURN result;
      END;
      $$;

      ALTER TABLE asset_templates ENABLE ROW LEVEL SECURITY; ALTER TABLE asset_templates FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS asset_templates_workspace_isolation ON asset_templates;
      CREATE POLICY asset_templates_workspace_isolation ON asset_templates
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);

      ALTER TABLE asset_capabilities ENABLE ROW LEVEL SECURITY; ALTER TABLE asset_capabilities FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS asset_capabilities_workspace_isolation ON asset_capabilities;
      CREATE POLICY asset_capabilities_workspace_isolation ON asset_capabilities
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);

      ALTER TABLE asset_content_items ENABLE ROW LEVEL SECURITY; ALTER TABLE asset_content_items FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS asset_content_items_workspace_isolation ON asset_content_items;
      CREATE POLICY asset_content_items_workspace_isolation ON asset_content_items
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);

      ALTER TABLE asset_media_assets ENABLE ROW LEVEL SECURITY; ALTER TABLE asset_media_assets FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS asset_media_assets_workspace_isolation ON asset_media_assets;
      CREATE POLICY asset_media_assets_workspace_isolation ON asset_media_assets
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);

      ALTER TABLE asset_seo_records ENABLE ROW LEVEL SECURITY; ALTER TABLE asset_seo_records FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS asset_seo_records_workspace_isolation ON asset_seo_records;
      CREATE POLICY asset_seo_records_workspace_isolation ON asset_seo_records
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);

      ALTER TABLE asset_quality_checks ENABLE ROW LEVEL SECURITY; ALTER TABLE asset_quality_checks FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS asset_quality_checks_workspace_isolation ON asset_quality_checks;
      CREATE POLICY asset_quality_checks_workspace_isolation ON asset_quality_checks
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);

      ALTER TABLE asset_builds ENABLE ROW LEVEL SECURITY; ALTER TABLE asset_builds FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS asset_builds_workspace_isolation ON asset_builds;
      CREATE POLICY asset_builds_workspace_isolation ON asset_builds
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(PREVIOUS_RESOLVER_SQL);
    await queryRunner.query(`
      ALTER TABLE deployments DROP CONSTRAINT IF EXISTS fk_deployments_domain_same_workspace;
      ALTER TABLE deployments DROP CONSTRAINT IF EXISTS fk_deployments_publication_same_workspace;
      ALTER TABLE deployments DROP COLUMN IF EXISTS created_by;
      ALTER TABLE deployments DROP COLUMN IF EXISTS finished_at;
      ALTER TABLE deployments DROP COLUMN IF EXISTS health_status;
      ALTER TABLE deployments DROP COLUMN IF EXISTS domain_id;
      ALTER TABLE deployments DROP COLUMN IF EXISTS publication_id;
      DROP TABLE IF EXISTS asset_builds CASCADE;
      DROP TABLE IF EXISTS asset_quality_checks CASCADE;
      DROP TABLE IF EXISTS asset_seo_records CASCADE;
      DROP TABLE IF EXISTS asset_media_assets CASCADE;
      DROP TABLE IF EXISTS asset_content_items CASCADE;
      ALTER TABLE assets DROP CONSTRAINT IF EXISTS fk_assets_template_same_workspace;
      ALTER TABLE assets DROP COLUMN IF EXISTS factory_status_updated_at;
      ALTER TABLE assets DROP COLUMN IF EXISTS factory_status;
      ALTER TABLE assets DROP COLUMN IF EXISTS template_id;
      DROP TABLE IF EXISTS asset_capabilities CASCADE;
      DROP TABLE IF EXISTS asset_templates CASCADE;
      DROP INDEX IF EXISTS uq_asset_publications_workspace_id;
      DROP INDEX IF EXISTS uq_asset_pages_workspace_id;
      DROP INDEX IF EXISTS uq_domains_workspace_id;
    `);
  }
}
