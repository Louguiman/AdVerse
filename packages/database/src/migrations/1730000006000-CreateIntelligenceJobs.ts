import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateIntelligenceJobs1730000006000 implements MigrationInterface {
  name = 'CreateIntelligenceJobs1730000006000';
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS intelligence_jobs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        job_type VARCHAR(60) NOT NULL,
        status VARCHAR(30) NOT NULL DEFAULT 'queued',
        idempotency_key VARCHAR(160),
        source_id UUID,
        opportunity_id UUID,
        requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        result JSONB,
        error TEXT,
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 3,
        started_at TIMESTAMPTZ,
        finished_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT uq_intelligence_jobs_id_workspace UNIQUE(workspace_id, id),
        CONSTRAINT fk_intelligence_jobs_source FOREIGN KEY (workspace_id, source_id)
          REFERENCES signal_sources(workspace_id, id) ON DELETE SET NULL,
        CONSTRAINT fk_intelligence_jobs_opportunity FOREIGN KEY (workspace_id, opportunity_id)
          REFERENCES opportunities(workspace_id, id) ON DELETE CASCADE
      );
      CREATE UNIQUE INDEX IF NOT EXISTS uq_intelligence_jobs_idempotency
        ON intelligence_jobs(workspace_id, job_type, idempotency_key) WHERE idempotency_key IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_intelligence_jobs_status ON intelligence_jobs(workspace_id, status, created_at DESC);
      ALTER TABLE intelligence_jobs ENABLE ROW LEVEL SECURITY;
      ALTER TABLE intelligence_jobs FORCE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS intelligence_jobs_workspace_isolation ON intelligence_jobs;
      CREATE POLICY intelligence_jobs_workspace_isolation ON intelligence_jobs
        USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
        WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
    `);
  }
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS intelligence_jobs CASCADE;`);
  }
}
