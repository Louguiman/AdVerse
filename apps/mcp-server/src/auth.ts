export interface McpApiAuth {
  baseUrl: string;
  apiKey?: string;
  accessToken?: string;
  workspaceId?: string;
}

export function readMcpApiAuth(env: NodeJS.ProcessEnv = process.env): McpApiAuth {
  const baseUrl = env.ADVERSE_API_BASE_URL?.trim();
  if (!baseUrl) throw new Error('ADVERSE_API_BASE_URL is required');
  const apiKey = env.ADVERSE_API_KEY?.trim() || undefined;
  const accessToken = env.ADVERSE_ACCESS_TOKEN?.trim() || undefined;
  if (!apiKey && !accessToken) throw new Error('ADVERSE_API_KEY or ADVERSE_ACCESS_TOKEN is required');
  return { baseUrl, apiKey, accessToken, workspaceId: env.ADVERSE_WORKSPACE_ID?.trim() || undefined };
}

export function buildMcpApiHeaders(auth: McpApiAuth): Record<string, string> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (auth.apiKey) headers['x-api-key'] = auth.apiKey;
  else if (auth.accessToken) headers.authorization = `Bearer ${auth.accessToken}`;
  if (auth.workspaceId) headers['x-workspace-id'] = auth.workspaceId;
  return headers;
}
