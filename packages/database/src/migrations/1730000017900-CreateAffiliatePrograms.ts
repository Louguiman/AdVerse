import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAffiliatePrograms1730000017900 implements MigrationInterface {
  name = 'CreateAffiliatePrograms1730000017900';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $$ BEGIN CREATE TYPE affiliate_settlement_status_enum AS ENUM ('pending','approved','reversed','paid'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await queryRunner.query(`
      CREATE TABLE affiliate_programs (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        provider_key varchar(80) NOT NULL,
        external_program_id varchar(120) NOT NULL,
        name varchar(160) NOT NULL,
        status monetization_channel_status_enum NOT NULL DEFAULT 'draft',
        config jsonb NOT NULL DEFAULT '{}'::jsonb,
        secret_ref varchar(200),
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        deleted_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, provider_key, external_program_id)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE affiliate_accounts (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        program_id uuid NOT NULL REFERENCES affiliate_programs(id) ON DELETE CASCADE,
        provider_account_id uuid REFERENCES monetization_provider_accounts(id) ON DELETE SET NULL,
        name varchar(160) NOT NULL,
        status monetization_channel_status_enum NOT NULL DEFAULT 'draft',
        config jsonb NOT NULL DEFAULT '{}'::jsonb,
        secret_ref varchar(200),
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        deleted_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, program_id, name)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE affiliate_campaigns (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        program_id uuid NOT NULL REFERENCES affiliate_programs(id) ON DELETE CASCADE,
        account_id uuid REFERENCES affiliate_accounts(id) ON DELETE SET NULL,
        key varchar(80) NOT NULL,
        name varchar(160) NOT NULL,
        status monetization_channel_status_enum NOT NULL DEFAULT 'draft',
        config jsonb NOT NULL DEFAULT '{}'::jsonb,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        deleted_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, key)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE affiliate_links (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        campaign_id uuid NOT NULL REFERENCES affiliate_campaigns(id) ON DELETE CASCADE,
        asset_id uuid REFERENCES assets(id) ON DELETE SET NULL,
        key varchar(80) NOT NULL,
        token varchar(120) NOT NULL,
        destination_url text NOT NULL,
        disclosure_text varchar(240) NOT NULL,
        requires_disclosure boolean NOT NULL DEFAULT true,
        rel varchar(120) NOT NULL DEFAULT 'nofollow sponsored',
        status monetization_channel_status_enum NOT NULL DEFAULT 'draft',
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        deleted_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, token),
        UNIQUE (workspace_id, key)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_affiliate_links_asset_status ON affiliate_links (workspace_id, asset_id, status) WHERE deleted_at IS NULL`);
    await queryRunner.query(`
      CREATE TABLE affiliate_clicks (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        link_id uuid NOT NULL REFERENCES affiliate_links(id) ON DELETE CASCADE,
        dedupe_key varchar(180) NOT NULL,
        provider_click_id varchar(120),
        occurred_at timestamptz NOT NULL DEFAULT now(),
        referrer text,
        user_agent_hash varchar(64),
        ip_hash varchar(64),
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, dedupe_key)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_affiliate_clicks_link_occurred ON affiliate_clicks (workspace_id, link_id, occurred_at)`);
    await queryRunner.query(`
      CREATE TABLE affiliate_conversions (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        link_id uuid NOT NULL REFERENCES affiliate_links(id) ON DELETE CASCADE,
        click_id uuid REFERENCES affiliate_clicks(id) ON DELETE SET NULL,
        provider_key varchar(80) NOT NULL,
        provider_tx_id varchar(160) NOT NULL,
        amount numeric(20,4) NOT NULL,
        currency varchar(3) NOT NULL DEFAULT 'XXX',
        status affiliate_settlement_status_enum NOT NULL DEFAULT 'pending',
        occurred_at timestamptz NOT NULL DEFAULT now(),
        raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
        normalized_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        processed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, provider_key, provider_tx_id)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_affiliate_conversions_status_occurred ON affiliate_conversions (workspace_id, status, occurred_at)`);
    await queryRunner.query(`
      CREATE TABLE affiliate_commissions (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        conversion_id uuid NOT NULL REFERENCES affiliate_conversions(id) ON DELETE CASCADE,
        amount numeric(20,4) NOT NULL,
        currency varchar(3) NOT NULL DEFAULT 'XXX',
        rate numeric(7,4) NOT NULL DEFAULT 0,
        status affiliate_settlement_status_enum NOT NULL DEFAULT 'pending',
        approved_at timestamptz,
        reversed_at timestamptz,
        paid_at timestamptz,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, conversion_id)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_affiliate_commissions_status ON affiliate_commissions (workspace_id, status)`);
    await queryRunner.query(`
      CREATE TABLE affiliate_payouts (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        account_id uuid NOT NULL REFERENCES affiliate_accounts(id) ON DELETE CASCADE,
        provider_key varchar(80) NOT NULL,
        provider_tx_id varchar(160) NOT NULL,
        amount numeric(20,4) NOT NULL,
        currency varchar(3) NOT NULL DEFAULT 'XXX',
        status affiliate_settlement_status_enum NOT NULL DEFAULT 'pending',
        period_start timestamptz NOT NULL,
        period_end timestamptz NOT NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        processed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (workspace_id, provider_key, provider_tx_id),
        CHECK (period_start <= period_end)
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_affiliate_payouts_status ON affiliate_payouts (workspace_id, status)`);
    await queryRunner.query(`
      DO $$
      DECLARE t text;
      BEGIN
        FOREACH t IN ARRAY ARRAY['affiliate_programs','affiliate_accounts','affiliate_campaigns','affiliate_links','affiliate_clicks','affiliate_conversions','affiliate_commissions','affiliate_payouts'] LOOP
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
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION resolve_affiliate_link(p_token text)
      RETURNS jsonb
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = public
      AS $$
      DECLARE result jsonb;
      BEGIN
        PERFORM set_config('row_security', 'off', true);
        SELECT jsonb_build_object(
          'workspaceId', al.workspace_id,
          'linkId', al.id,
          'campaignId', al.campaign_id,
          'programId', ac.program_id,
          'assetId', al.asset_id,
          'providerKey', ap.provider_key,
          'token', al.token,
          'destinationUrl', al.destination_url,
          'disclosureText', al.disclosure_text,
          'requiresDisclosure', al.requires_disclosure,
          'rel', al.rel,
          'status', al.status
        ) INTO result
        FROM affiliate_links al
        JOIN affiliate_campaigns ac ON ac.id = al.campaign_id AND ac.workspace_id = al.workspace_id
        JOIN affiliate_programs ap ON ap.id = ac.program_id AND ap.workspace_id = ac.workspace_id
        WHERE al.token = p_token
          AND al.deleted_at IS NULL
          AND al.status = 'active'
          AND ac.deleted_at IS NULL
          AND ac.status = 'active'
          AND ap.deleted_at IS NULL
          AND ap.status = 'active'
        LIMIT 1;
        RETURN result;
      END;
      $$
    `);
    await queryRunner.query(`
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
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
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
            ), '[]'::jsonb)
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
    `);
    await queryRunner.query(`DROP FUNCTION IF EXISTS resolve_affiliate_link(text)`);
    await queryRunner.query(`DROP TABLE IF EXISTS affiliate_payouts`);
    await queryRunner.query(`DROP TABLE IF EXISTS affiliate_commissions`);
    await queryRunner.query(`DROP TABLE IF EXISTS affiliate_conversions`);
    await queryRunner.query(`DROP TABLE IF EXISTS affiliate_clicks`);
    await queryRunner.query(`DROP TABLE IF EXISTS affiliate_links`);
    await queryRunner.query(`DROP TABLE IF EXISTS affiliate_campaigns`);
    await queryRunner.query(`DROP TABLE IF EXISTS affiliate_accounts`);
    await queryRunner.query(`DROP TABLE IF EXISTS affiliate_programs`);
    await queryRunner.query(`DROP TYPE IF EXISTS affiliate_settlement_status_enum`);
  }
}
