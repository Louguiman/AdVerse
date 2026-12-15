import 'reflect-metadata';
import 'dotenv/config';
import { AppDataSource } from '@adverse/database';
import { backfillMemoryEmbeddings } from './memory-embedding-backfill';

async function main() {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  const sinceHours = process.env.SINCE_HOURS ? Number(process.env.SINCE_HOURS) : undefined;
  const result = await backfillMemoryEmbeddings({
    workspaceId: process.env.WORKSPACE_ID || undefined,
    since: sinceHours !== undefined && Number.isFinite(sinceHours) && sinceHours > 0
      ? new Date(Date.now() - sinceHours * 60 * 60 * 1000)
      : undefined,
    limit: process.env.LIMIT ? Number(process.env.LIMIT) : undefined,
    dryRun: process.env.DRY_RUN === '1',
  });
  console.log('memory embedding backfill', result);
  await AppDataSource.destroy();
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
