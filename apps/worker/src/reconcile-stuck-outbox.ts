import 'reflect-metadata';
import 'dotenv/config';
import IORedis from 'ioredis';
import { AppDataSource } from '@adverse/database';
import { createQueues } from './queues/create';
import { reconcileStuckEvents } from './outbox-reconciler';
import { getWorkerEnv } from './env';

async function main() {
  const env = getWorkerEnv();
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  const connection = new IORedis(env.redisUrl, { maxRetriesPerRequest: null });
  const queues = createQueues(connection);
  const result = await reconcileStuckEvents(queues, {
    staleAfterMs: process.env.STALE_AFTER_MS ? Number(process.env.STALE_AFTER_MS) : env.outboxStaleAfterMs,
    limit: process.env.LIMIT ? Number(process.env.LIMIT) : undefined,
  });
  console.log('outbox reconciliation', result);
  await AppDataSource.destroy();
  await connection.quit();
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
