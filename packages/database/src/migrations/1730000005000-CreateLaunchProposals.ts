import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateLaunchProposals1730000005000 implements MigrationInterface {
  name = 'CreateLaunchProposals1730000005000';
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS launch_proposals (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        opportunity_id UUID NOT NULL,
        portfolio_id UUID NOT NULL,
        proposed_by UUID REFERENCES users(id) ON DELETE SET NULL,
        name VARCHAR(160) NOT NULL,
        slug VARCHAR(140) NOT NULL,
        status VARCHAR(30) NOT NULL DEFAULT 'proposed',
        plan JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT fk_launch_proposal_opportunity FOREIGN KEY (workspace_id, opportunity_id)
          REFERENCES opportunities(workspace_id, id) ON DELETE CASCADE,
        CONSTRAINT fk_launch_proposal_portfolio FOREIGN KEY (workspace_id, portfolio_id)
          REFERENCES portfolios(workspace_id, id) ON DELETE RESTRICT
      );
      CREATE INDEX IF NOT EXISTS idx_launch_proposals_opportunity ON launch_proposals(workspace_id, opportunity_id, created_at DESC);
      ALTER TABLE launch_proposals ENABLE ROW LEVEL SECURITY;
      ALTER TABLE launch_proposals FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS launch_proposals_workspace_isolation ON launch_proposals;
      CREATE POLICY launch_proposals_workspace_isolation ON launch_proposals
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
    `);
  }
  public async down(queryRunner: QueryRunner): Promise<void> { await queryRunner.query(`DROP TABLE IF EXISTS launch_proposals CASCADE;`); }
}
