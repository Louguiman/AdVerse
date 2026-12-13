import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAgentDefinitionMetadata1730000009501 implements MigrationInterface {
  name = 'AddAgentDefinitionMetadata1730000009501';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE agent_definitions
        ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE agent_definitions DROP COLUMN IF EXISTS metadata;`);
  }
}
