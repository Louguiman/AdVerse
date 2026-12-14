import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { QUEUES } from './routes';

export function createQueues(connection: IORedis): Record<string, Queue> {
  return Object.fromEntries(
    Object.values(QUEUES).map((name) => [name, new Queue(name, { connection })]),
  ) as Record<string, Queue>;
}
