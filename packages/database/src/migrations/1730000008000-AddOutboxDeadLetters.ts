import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOutboxDeadLetters1730000008000 implements MigrationInterface {
  name = 'AddOutboxDeadLetters1730000008000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE outbox_events
        ADD COLUMN IF NOT EXISTS dead_lettered_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS dead_letter_reason TEXT;
      CREATE INDEX IF NOT EXISTS idx_outbox_dead_letters
        ON outbox_events(created_at DESC)
        WHERE dead_lettered_at IS NOT NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS idx_outbox_dead_letters;
      ALTER TABLE outbox_events
        DROP COLUMN IF EXISTS dead_letter_reason,
        DROP COLUMN IF EXISTS dead_lettered_at;
    `);
  }
}
