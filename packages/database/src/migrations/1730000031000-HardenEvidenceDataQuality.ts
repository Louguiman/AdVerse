import { MigrationInterface, QueryRunner } from 'typeorm';

export class HardenEvidenceDataQuality1730000031000 implements MigrationInterface {
  name = 'HardenEvidenceDataQuality1730000031000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_opportunity_evidence_content_hash ON opportunity_evidence (workspace_id, opportunity_id, content_hash)`);
    await queryRunner.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_opportunity_evidence_verification') THEN
          ALTER TABLE opportunity_evidence ADD CONSTRAINT chk_opportunity_evidence_verification
            CHECK (verification_status IN ('unverified', 'estimated', 'provider', 'verified', 'rejected')) NOT VALID;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_opportunity_evidence_expiry') THEN
          ALTER TABLE opportunity_evidence ADD CONSTRAINT chk_opportunity_evidence_expiry
            CHECK (expires_at IS NULL OR expires_at > observed_at) NOT VALID;
        END IF;
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE opportunity_evidence DROP CONSTRAINT IF EXISTS chk_opportunity_evidence_expiry;
      ALTER TABLE opportunity_evidence DROP CONSTRAINT IF EXISTS chk_opportunity_evidence_verification;
      DROP INDEX IF EXISTS idx_opportunity_evidence_content_hash;
    `);
  }
}
