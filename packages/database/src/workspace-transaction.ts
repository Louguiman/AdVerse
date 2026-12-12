import { DataSource, EntityManager } from 'typeorm';

export interface WorkspaceContext {
  workspaceId: string;
  userId?: string;
}

export async function withWorkspaceContext<T>(
  dataSource: DataSource,
  context: WorkspaceContext,
  callback: (manager: EntityManager) => Promise<T>,
): Promise<T> {
  return dataSource.transaction(async (manager) => {
    await manager.query(`SELECT set_config('app.workspace_id', $1, true)`, [context.workspaceId]);
    if (context.userId) {
      await manager.query(`SELECT set_config('app.user_id', $1, true)`, [context.userId]);
    }
    return callback(manager);
  });
}
