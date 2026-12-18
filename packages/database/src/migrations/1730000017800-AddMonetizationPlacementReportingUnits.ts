import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMonetizationPlacementReportingUnits1730000017800 implements MigrationInterface {
  name = 'AddMonetizationPlacementReportingUnits1730000017800';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE monetization_placements ADD COLUMN reporting_unit varchar(80) NULL`);
    await queryRunner.query(`UPDATE monetization_placements SET reporting_unit = key WHERE reporting_unit IS NULL`);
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
    await queryRunner.query(`ALTER TABLE monetization_placements DROP COLUMN IF EXISTS reporting_unit`);
  }
}
