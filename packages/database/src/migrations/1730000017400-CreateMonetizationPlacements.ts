import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMonetizationPlacements1730000017400 implements MigrationInterface {
  name = 'CreateMonetizationPlacements1730000017400';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE monetization_placement_policy_status_enum AS ENUM ('unknown','eligible','review','blocked')`);
    await queryRunner.query(`
      CREATE TABLE monetization_placements (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        asset_id uuid NOT NULL,
        channel_id uuid NOT NULL,
        key varchar(80) NOT NULL,
        provider_key varchar(80) NULL,
        slot varchar(120) NOT NULL,
        format varchar(60) NOT NULL DEFAULT 'banner',
        position varchar(60) NOT NULL DEFAULT 'inline',
        status monetization_channel_status_enum NOT NULL DEFAULT 'draft',
        requires_consent boolean NOT NULL DEFAULT true,
        policy_status monetization_placement_policy_status_enum NOT NULL DEFAULT 'unknown',
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz NULL,
        CONSTRAINT fk_monetization_placements_asset FOREIGN KEY (workspace_id, asset_id)
          REFERENCES assets(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT fk_monetization_placements_channel FOREIGN KEY (workspace_id, channel_id)
          REFERENCES monetization_channels(workspace_id, id) ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_monetization_placements_id_workspace ON monetization_placements(workspace_id, id)`);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_monetization_placements_workspace_asset_key ON monetization_placements(workspace_id, asset_id, key) WHERE deleted_at IS NULL`);
    await queryRunner.query(`CREATE INDEX idx_monetization_placements_workspace_asset_status ON monetization_placements(workspace_id, asset_id, status)`);
    await queryRunner.query(`ALTER TABLE monetization_placements ENABLE ROW LEVEL SECURITY`);
    await queryRunner.query(`ALTER TABLE monetization_placements FORCE ROW LEVEL SECURITY`);
    await queryRunner.query(`CREATE POLICY monetization_placements_workspace_isolation ON monetization_placements
      USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
      WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)`);
    await queryRunner.query(`DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
        EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON monetization_placements TO adverse_app';
      END IF;
    END $$;`);

    // Backfill from active ads channels with configured slot.
    await queryRunner.query(`
      INSERT INTO monetization_placements (workspace_id, asset_id, channel_id, key, provider_key, slot, format, position, status, requires_consent, policy_status, metadata)
      SELECT mc.workspace_id, mc.asset_id, mc.id, mc.key,
        COALESCE(mc.provider_key, cfg.config->>'provider'),
        cfg.config->>'slot',
        COALESCE(cfg.config->>'format', 'banner'),
        COALESCE(cfg.config->>'position', 'inline'),
        'active'::monetization_channel_status_enum,
        COALESCE((cfg.config->>'requiresConsent')::boolean, true),
        'unknown'::monetization_placement_policy_status_enum,
        jsonb_build_object('backfilledFromChannelConfig', true)
      FROM monetization_channels mc
      JOIN LATERAL (
        SELECT c.config FROM monetization_channel_configurations c
        WHERE c.workspace_id = mc.workspace_id AND c.channel_id = mc.id
        ORDER BY c.version DESC, c.created_at DESC LIMIT 1
      ) cfg ON true
      WHERE mc.deleted_at IS NULL AND mc.asset_id IS NOT NULL AND mc.status = 'active' AND mc.kind = 'ads' AND COALESCE(cfg.config->>'slot','') <> ''
      ON CONFLICT DO NOTHING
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
                  'policyStatus', mp.policy_status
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
                  'policyStatus', 'unknown'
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
      $$;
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
              SELECT jsonb_agg(jsonb_build_object(
                'key', mc.key,
                'provider', COALESCE(mc.provider_key, cfg.config->>'provider'),
                'slot', cfg.config->>'slot',
                'format', COALESCE(cfg.config->>'format', 'banner'),
                'position', COALESCE(cfg.config->>'position', 'inline'),
                'enabled', true,
                'requiresConsent', COALESCE((cfg.config->>'requiresConsent')::boolean, true)
              ) ORDER BY cfg.created_at DESC)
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
      $$;
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS monetization_placements`);
    await queryRunner.query(`DROP TYPE IF EXISTS monetization_placement_policy_status_enum`);
  }
}
