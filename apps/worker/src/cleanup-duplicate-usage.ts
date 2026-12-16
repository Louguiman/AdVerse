import 'reflect-metadata';
import 'dotenv/config';
import { AppDataSource } from '@adverse/database';
import { cleanupDuplicateUsage } from './usage-duplicate-cleanup';

async function main() {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  const sinceHours = process.env.SINCE_HOURS ? Number(process.env.SINCE_HOURS) : undefined;
  const result = await cleanupDuplicateUsage({
    workspaceId: process.env.WORKSPACE_ID || undefined,
    since: sinceHours !== undefined && Number.isFinite(sinceHours) && sinceHours > 0
      ? new Date(Date.now() - sinceHours * 60 * 60 * 1000)
      : undefined,
    limit: process.env.LIMIT ? Number(process.env.LIMIT) : undefined,
    dryRun: process.env.APPLY !== '1',
  });
  console.log('duplicate usage cleanup', result);
  await AppDataSource.destroy();
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
