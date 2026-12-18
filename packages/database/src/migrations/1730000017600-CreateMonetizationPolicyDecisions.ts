import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMonetizationPolicyDecisions1730000017600 implements MigrationInterface {
  name = 'CreateMonetizationPolicyDecisions1730000017600';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE monetization_policy_decision_status_enum AS ENUM ('unknown','eligible','review','blocked')`);
    await queryRunner.query(`
      CREATE TABLE monetization_policy_decisions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        subject_type varchar(60) NOT NULL,
        subject_id uuid NOT NULL,
        policy_key varchar(80) NOT NULL,
        status monetization_policy_decision_status_enum NOT NULL DEFAULT 'unknown',
        reason varchar(500) NULL,
        evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
        version integer NOT NULL DEFAULT 1,
        evaluated_at timestamptz NOT NULL DEFAULT now(),
        expires_at timestamptz NULL,
        decided_by uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        recorded_event_id uuid NULL,
        applied_at timestamptz NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_monetization_policy_decisions_id_workspace ON monetization_policy_decisions(workspace_id, id)`);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_monetization_policy_decisions_scope ON monetization_policy_decisions(workspace_id, subject_type, subject_id, policy_key)`);
    await queryRunner.query(`CREATE INDEX idx_monetization_policy_decisions_workspace_status ON monetization_policy_decisions(workspace_id, status, evaluated_at DESC)`);
    await queryRunner.query(`ALTER TABLE monetization_policy_decisions ENABLE ROW LEVEL SECURITY`);
    await queryRunner.query(`ALTER TABLE monetization_policy_decisions FORCE ROW LEVEL SECURITY`);
    await queryRunner.query(`CREATE POLICY monetization_policy_decisions_workspace_isolation ON monetization_policy_decisions
      USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
      WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)`);
    await queryRunner.query(`DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adverse_app') THEN
        EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON monetization_policy_decisions TO adverse_app';
      END IF;
    END $$;`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP POLICY IF EXISTS monetization_policy_decisions_workspace_isolation ON monetization_policy_decisions`);
    await queryRunner.query(`DROP TABLE IF EXISTS monetization_policy_decisions`);
    await queryRunner.query(`DROP TYPE IF EXISTS monetization_policy_decision_status_enum`);
  }
}
