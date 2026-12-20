export const PERMISSIONS = {
  WORKSPACE_READ: 'workspace.read',
  WORKSPACE_UPDATE: 'workspace.update',
  MEMBERS_MANAGE: 'members.manage',
  ROLES_MANAGE: 'roles.manage',
  PORTFOLIOS_MANAGE: 'portfolios.manage',
  ASSETS_MANAGE: 'assets.manage',
  OPPORTUNITIES_MANAGE: 'opportunities.manage',
  AGENTS_READ: 'agents.read',
  AGENTS_MANAGE: 'agents.manage',
  ANALYTICS_READ: 'analytics.read',
  ANALYTICS_MANAGE: 'analytics.manage',
  MONETIZATION_READ: 'monetization.read',
  MONETIZATION_MANAGE: 'monetization.manage',
  FINANCE_READ: 'finance.read',
  FINANCE_MANAGE: 'finance.manage',
  ORG_MANAGE: 'org.manage',
  WORKSPACE_MANAGE: 'workspace.manage',
  PLANS_READ: 'plans.read',
  PLANS_MANAGE: 'plans.manage',
  FLAGS_READ: 'flags.read',
  FLAGS_MANAGE: 'flags.manage',
  SUPPORT_READ: 'support.read',
  SUPPORT_MANAGE: 'support.manage',
  BILLING_READ: 'billing.read',
  BILLING_MANAGE: 'billing.manage',
  DEVELOPER_READ: 'developer.read',
  DEVELOPER_MANAGE: 'developer.manage',
  COMPLIANCE_READ: 'compliance.read',
  COMPLIANCE_MANAGE: 'compliance.manage',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export function hasPermission(granted: string[] | undefined, required: string): boolean {
  if (!granted || granted.length === 0) return false;
  if (granted.includes('*')) return true;
  if (granted.includes(required)) return true;
  const [resource] = required.split('.');
  return granted.includes(`${resource}.*`);
}
