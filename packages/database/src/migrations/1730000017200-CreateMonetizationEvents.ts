import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMonetizationEvents1730000017200 implements MigrationInterface {
  name = 'CreateMonetizationEvents1730000017200';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE monetization_event_status_enum AS ENUM ('received','normalized','ignored','failed')`);
    await queryRunner.query(`
      CREATE TABLE monetization_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        provider_key varchar(80) NOT NULL,
        provider_account_id uuid NULL,
        provider_event_id varchar(180) NOT NULL,
        event_type varchar(120) NOT NULL,
        status monetization_event_status_enum NOT NULL DEFAULT 'received',
        signature_valid boolean NULL,
        raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
        normalized_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
        error_message text NULL,
        received_at timestamptz NOT NULL DEFAULT now(),
        processed_at timestamptz NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_monetization_events_provider_account FOREIGN KEY (workspace_id, provider_account_id)
          REFERENCES monetization_provider_accounts(workspace_id, id) ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_monetization_events_provider_event ON monetization_events(workspace_id, provider_key, provider_event_id)`);
    await queryRunner.query(`CREATE INDEX idx_monetization_events_workspace_status ON monetization_events(workspace_id, status, received_at DESC)`);
    await queryRunner.query(`ALTER TABLE monetization_events ENABLE ROW LEVEL SECURITY`);
    await queryRunner.query(`ALTER TABLE monetization_events FORCE ROW LEVEL SECURITY`);
    await queryRunner.query(`CREATE POLICY monetization_events_workspace_isolation ON monetization_events
      USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
      WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)`);
    await queryRunner.query(`DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
        EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON monetization_events TO adverse_app';
      END IF;
    END $$;`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP POLICY IF EXISTS monetization_events_workspace_isolation ON monetization_events`);
    await queryRunner.query(`DROP TABLE IF EXISTS monetization_events`);
    await queryRunner.query(`DROP TYPE IF EXISTS monetization_event_status_enum`);
  }
}
