import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAgentEvaluationUpdatedAt1730000009502 implements MigrationInterface {
  name = 'AddAgentEvaluationUpdatedAt1730000009502';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE agent_evaluations
        ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE agent_evaluations DROP COLUMN IF EXISTS updated_at;`);
  }
}
