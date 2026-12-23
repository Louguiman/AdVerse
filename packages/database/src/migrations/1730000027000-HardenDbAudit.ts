import { MigrationInterface, QueryRunner } from 'typeorm';

export class HardenDbAudit1730000027000 implements MigrationInterface {
  name = 'HardenDbAudit1730000027000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_analytics_experiment_variants_workspace_id ON analytics_experiment_variants (workspace_id);
      CREATE INDEX IF NOT EXISTS idx_analytics_recommendation_approvals_workspace_id ON analytics_recommendation_approvals (workspace_id);
      CREATE INDEX IF NOT EXISTS idx_asset_configs_workspace_id ON asset_configs (workspace_id);
      CREATE INDEX IF NOT EXISTS idx_opportunity_reviews_workspace_id ON opportunity_reviews (workspace_id);
      CREATE INDEX IF NOT EXISTS idx_outbox_events_workspace_id ON outbox_events (workspace_id);

      REVOKE ALL ON FUNCTION resolve_published_asset(text) FROM PUBLIC;
      REVOKE ALL ON FUNCTION resolve_affiliate_link(text) FROM PUBLIC;
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
          GRANT EXECUTE ON FUNCTION resolve_published_asset(text) TO adverse_app;
          GRANT EXECUTE ON FUNCTION resolve_affiliate_link(text) TO adverse_app;
        END IF;
      END
      $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS idx_analytics_experiment_variants_workspace_id;
      DROP INDEX IF EXISTS idx_analytics_recommendation_approvals_workspace_id;
      DROP INDEX IF EXISTS idx_asset_configs_workspace_id;
      DROP INDEX IF EXISTS idx_opportunity_reviews_workspace_id;
      DROP INDEX IF EXISTS idx_outbox_events_workspace_id;

      GRANT EXECUTE ON FUNCTION resolve_published_asset(text) TO PUBLIC;
      GRANT EXECUTE ON FUNCTION resolve_affiliate_link(text) TO PUBLIC;
    `);
  }
}
