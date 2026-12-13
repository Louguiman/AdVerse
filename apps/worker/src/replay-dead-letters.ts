import 'reflect-metadata';
import 'dotenv/config';
import { AppDataSource } from '@adverse/database';
import { replayDeadLetters } from './outbox-failures';

async function main() {
  const workspaceId = process.env.WORKSPACE_ID;
  if (!workspaceId) throw new Error('WORKSPACE_ID is required');
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  const eventType = process.env.EVENT_TYPE || undefined;
  const limit = process.env.LIMIT ? Number(process.env.LIMIT) : undefined;
  const replayed = await replayDeadLetters({ workspaceId, eventType, limit });
  console.log(`replayed ${replayed} dead-letter event(s) for workspace ${workspaceId}`);
  await AppDataSource.destroy();
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
