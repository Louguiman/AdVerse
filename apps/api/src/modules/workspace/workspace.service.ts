import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

@Injectable()
export class WorkspaceService {
  constructor(private readonly dataSource: DataSource) {}

  async listForUser(userId: string) {
    return this.dataSource.query(
      `SELECT w.id, w.name, w.slug, w.type, w.status, r.key as role
       FROM workspace_members wm
       JOIN workspaces w ON w.id = wm.workspace_id
       JOIN workspace_roles r ON r.id = wm.role_id AND r.workspace_id = wm.workspace_id
       WHERE wm.user_id = $1 AND wm.status = 'active'
       ORDER BY w.created_at DESC`,
      [userId],
    );
  }
}
