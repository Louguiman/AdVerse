import Redis from 'ioredis';
import type { RateLimitDecision, RateLimitStore } from './rate-limit.store';

const TAKE_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
return count
`;

export class RedisRateLimitStore implements RateLimitStore {
  private readonly redis: Redis;
  private connection: Promise<void> | null = null;

  constructor(url: string) {
    this.redis = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 1 });
  }

  async take(key: string, windowMs: number): Promise<RateLimitDecision> {
    await this.connect();
    const window = Math.floor(Date.now() / windowMs);
    const redisKey = `rate-limit:${window}:${key}`;
    const result = await this.redis.eval(TAKE_SCRIPT, 1, redisKey, String(windowMs));
    const count = Number(result);
    return { count, resetAt: (window + 1) * windowMs };
  }

  async ping(): Promise<void> {
    await this.connect();
    await this.redis.ping();
  }

  async close(): Promise<void> {
    if (this.connection) await this.connection.catch(() => undefined);
    await this.redis.quit();
  }

  private async connect(): Promise<void> {
    if (!this.connection) this.connection = this.redis.connect();
    await this.connection;
  }
}
