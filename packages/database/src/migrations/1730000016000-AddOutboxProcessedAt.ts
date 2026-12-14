import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOutboxProcessedAt1730000016000 implements MigrationInterface {
  name = 'AddOutboxProcessedAt1730000016000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE outbox_events ADD COLUMN IF NOT EXISTS processed_at timestamptz NULL`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_outbox_processed_at ON outbox_events (processed_at) WHERE processed_at IS NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS idx_outbox_processed_at`);
    await queryRunner.query(`ALTER TABLE outbox_events DROP COLUMN IF EXISTS processed_at`);
  }
}
