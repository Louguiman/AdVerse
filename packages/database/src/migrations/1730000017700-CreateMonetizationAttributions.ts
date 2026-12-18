import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMonetizationAttributions1730000017700 implements MigrationInterface {
  name = 'CreateMonetizationAttributions1730000017700';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE monetization_attribution_status_enum AS ENUM ('pending','confirmed','posted','rejected')`);
    await queryRunner.query(`
      CREATE TABLE monetization_attributions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        event_id uuid NOT NULL,
        asset_id uuid NULL,
        channel_id uuid NULL,
        placement_id uuid NULL,
        attribution_key varchar(180) NOT NULL,
        attribution_type varchar(40) NOT NULL DEFAULT 'direct',
        amount numeric(20,4) NOT NULL DEFAULT 0,
        currency varchar(3) NOT NULL DEFAULT 'XXX',
        confidence numeric(5,4) NOT NULL DEFAULT 1,
        status monetization_attribution_status_enum NOT NULL DEFAULT 'pending',
        source varchar(60) NOT NULL DEFAULT 'event',
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid NULL,
        posted_at timestamptz NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_monetization_attributions_event FOREIGN KEY (event_id)
          REFERENCES monetization_events(id) ON DELETE CASCADE,
        CONSTRAINT fk_monetization_attributions_asset FOREIGN KEY (workspace_id, asset_id)
          REFERENCES assets(workspace_id, id) ON DELETE SET NULL,
        CONSTRAINT fk_monetization_attributions_channel FOREIGN KEY (workspace_id, channel_id)
          REFERENCES monetization_channels(workspace_id, id) ON DELETE SET NULL,
        CONSTRAINT fk_monetization_attributions_placement FOREIGN KEY (workspace_id, placement_id)
          REFERENCES monetization_placements(workspace_id, id) ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_monetization_attributions_key ON monetization_attributions(workspace_id, attribution_key)`);
    await queryRunner.query(`CREATE INDEX idx_monetization_attributions_event ON monetization_attributions(workspace_id, event_id)`);
    await queryRunner.query(`CREATE INDEX idx_monetization_attributions_asset_status ON monetization_attributions(workspace_id, asset_id, status)`);
    await queryRunner.query(`ALTER TABLE monetization_attributions ENABLE ROW LEVEL SECURITY`);
    await queryRunner.query(`ALTER TABLE monetization_attributions FORCE ROW LEVEL SECURITY`);
    await queryRunner.query(`CREATE POLICY monetization_attributions_workspace_isolation ON monetization_attributions
      USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
      WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)`);
    await queryRunner.query(`DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
        EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON monetization_attributions TO adverse_app';
      END IF;
    END $$;`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP POLICY IF EXISTS monetization_attributions_workspace_isolation ON monetization_attributions`);
    await queryRunner.query(`DROP TABLE IF EXISTS monetization_attributions`);
    await queryRunner.query(`DROP TYPE IF EXISTS monetization_attribution_status_enum`);
  }
}
