export interface WorkerShutdownResources {
  metricsServer: {
    close(callback: (error?: Error) => void): unknown;
    closeAllConnections?: () => void;
  };
  workers: Array<{ close(): Promise<void> }>;
  queues: Array<{ close(): Promise<void> }>;
  connection: { quit(): Promise<unknown> };
  dataSource: { isInitialized: boolean; destroy(): Promise<void> };
}

export function createWorkerShutdown(resources: WorkerShutdownResources): () => Promise<void> {
  let closing: Promise<void> | null = null;
  return () => {
    if (!closing) {
      closing = (async () => {
        await Promise.allSettled(resources.workers.map((worker) => worker.close()));
        await Promise.allSettled(resources.queues.map((queue) => queue.close()));
        await new Promise<void>((resolve) => {
          resources.metricsServer.close(() => resolve());
          resources.metricsServer.closeAllConnections?.();
        });
        await resources.connection.quit().catch(() => undefined);
        if (resources.dataSource.isInitialized) await resources.dataSource.destroy();
      })();
    }
    return closing;
  };
}
