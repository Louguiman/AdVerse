export function isAgentsEnabled(agentsEnabled?: boolean | null): boolean {
  return Boolean(agentsEnabled);
}

export function canActivateAgentVersion(status: string): boolean {
  return status === 'validated';
}
