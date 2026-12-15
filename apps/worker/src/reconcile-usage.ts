import 'reflect-metadata';
import 'dotenv/config';
import { AppDataSource } from '@adverse/database';
import { reconcileUsage } from './usage-reconciler';

async function main() {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  const sinceHours = process.env.SINCE_HOURS ? Number(process.env.SINCE_HOURS) : 24;
  const result = await reconcileUsage({
    workspaceId: process.env.WORKSPACE_ID || undefined,
    since: Number.isFinite(sinceHours) && sinceHours > 0 ? new Date(Date.now() - sinceHours * 60 * 60 * 1000) : undefined,
    limit: process.env.LIMIT ? Number(process.env.LIMIT) : undefined,
  });
  console.log('usage reconciliation', JSON.stringify(result));
  await AppDataSource.destroy();
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
