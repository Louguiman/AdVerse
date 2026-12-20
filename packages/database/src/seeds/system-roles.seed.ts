import { DataSource, EntityManager } from 'typeorm';
import { WorkspaceRole } from '../entities/workspace-role.entity';

const roles = [
  { key: 'owner', name: 'Owner', permissions: ['*'] },
  {
    key: 'admin',
    name: 'Administrator',
    permissions: [
      'workspace.read',
      'workspace.update',
      'members.manage',
      'roles.manage',
      'portfolios.manage',
      'assets.manage',
      'domains.manage',
      'deployments.manage',
      'integrations.manage',
      'analytics.read',
      'analytics.manage',
      'finance.read',
      'finance.manage',
      'opportunities.manage',
      'agents.read',
      'agents.manage',
      'monetization.read',
      'monetization.manage',
      'org.manage',
      'workspace.manage',
      'plans.read',
      'plans.manage',
      'flags.read',
      'flags.manage',
      'support.read',
      'support.manage',
      'billing.read',
      'billing.manage',
      'developer.read',
      'developer.manage',
      'compliance.read',
      'compliance.manage',
    ],
  },
  {
    key: 'editor',
    name: 'Editor',
    permissions: ['portfolios.read', 'assets.read', 'content.manage', 'content.publish', 'agents.read'],
  },
  { key: 'analyst', name: 'Analyst', permissions: ['portfolios.read', 'assets.read', 'analytics.read', 'finance.read', 'opportunities.read', 'agents.read', 'monetization.read'] },
  {
    key: 'operator',
    name: 'Operator',
    permissions: ['portfolios.read', 'assets.manage', 'domains.manage', 'deployments.manage', 'integrations.manage', 'analytics.read', 'analytics.manage', 'agents.read', 'monetization.read', 'finance.read', 'finance.manage', 'workspace.manage', 'plans.read', 'flags.read', 'flags.manage', 'support.read', 'support.manage', 'billing.read', 'billing.manage', 'developer.read', 'developer.manage', 'compliance.read', 'compliance.manage'],
  },
];

export async function seedWorkspaceRoles(
  db: DataSource | EntityManager,
  workspaceId: string,
): Promise<void> {
  const run = async (manager: EntityManager) => {
    await manager.query(`SELECT set_config('app.workspace_id', $1, true)`, [workspaceId]);
    const repository = manager.getRepository(WorkspaceRole);
    for (const role of roles) {
      const existing = await repository.findOne({ where: { workspaceId, key: role.key } });
      if (existing) continue;
      await repository.insert({ workspaceId, ...role, isSystem: true });
    }
  };

  if (db instanceof DataSource) {
    await db.transaction(run);
  } else {
    await run(db);
  }
}
