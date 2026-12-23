import type { RateLimitStore } from './middleware/rate-limit.store';

export interface ApiShutdownApp {
  close(): Promise<void>;
}

export function createApiShutdown(app: ApiShutdownApp, store: RateLimitStore): () => Promise<void> {
  let closing: Promise<void> | null = null;
  return () => {
    if (!closing) {
      closing = (async () => {
        await app.close();
        await store.close?.();
      })();
    }
    return closing;
  };
}

export function registerApiShutdown(app: ApiShutdownApp, store: RateLimitStore): void {
  const shutdown = createApiShutdown(app, store);
  let stopping = false;
  const handleSignal = (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`[api] ${signal} received, shutting down`);
    void shutdown()
      .then(() => process.exit(0))
      .catch((err) => {
        console.error('[api] shutdown failed', err);
        process.exit(1);
      });
  };
  process.once('SIGTERM', handleSignal);
  process.once('SIGINT', handleSignal);
}
