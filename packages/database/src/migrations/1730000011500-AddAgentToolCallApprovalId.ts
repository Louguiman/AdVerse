import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAgentToolCallApprovalId1730000011500 implements MigrationInterface {
  name = 'AddAgentToolCallApprovalId1730000011500';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE agent_tool_calls ADD COLUMN IF NOT EXISTS approval_id uuid NULL`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_agent_tool_calls_workspace_approval ON agent_tool_calls (workspace_id, approval_id) WHERE approval_id IS NOT NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS idx_agent_tool_calls_workspace_approval`);
    await queryRunner.query(`ALTER TABLE agent_tool_calls DROP COLUMN IF EXISTS approval_id`);
  }
}
