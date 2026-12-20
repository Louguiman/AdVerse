import { createInterface } from 'node:readline';
import { buildMcpApiHeaders, readMcpApiAuth, type McpApiAuth } from './auth';

const PROTOCOL_VERSION = '2024-11-05';
const TOOL_NAME = 'adverse_api_request';

const TOOL_DEFINITION = {
  name: TOOL_NAME,
  description: 'Call the ADVERSE API with the configured workspace-scoped credentials.',
  inputSchema: {
    type: 'object',
    properties: {
      method: { type: 'string', enum: ['GET', 'POST', 'PATCH', 'DELETE'], default: 'GET' },
      path: { type: 'string', description: 'API path beginning with /, for example /tenant/members' },
      body: { type: 'object', description: 'Optional JSON request body' },
    },
    required: ['path'],
    additionalProperties: false,
  },
};

type JsonRpcId = string | number | null;
interface JsonRpcRequest {
  jsonrpc?: string;
  id?: JsonRpcId;
  method?: string;
  params?: Record<string, unknown>;
}
interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: JsonRpcId;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

function ok(id: JsonRpcId, result: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id, result };
}

function error(id: JsonRpcId, code: number, message: string): JsonRpcResponse {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

export async function handleMcpMessage(message: JsonRpcRequest, auth: McpApiAuth): Promise<JsonRpcResponse | null> {
  if (message.id === undefined) return null;
  const id = message.id;
  switch (message.method) {
    case 'initialize':
      return ok(id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: 'adverse-mcp-server', version: '0.1.0' },
      });
    case 'ping':
      return ok(id, {});
    case 'tools/list':
      return ok(id, { tools: [TOOL_DEFINITION] });
    case 'tools/call':
      return callTool(id, message.params, auth);
    default:
      return error(id, -32601, 'Method not found');
  }
}

async function callTool(id: JsonRpcId, params: Record<string, unknown> | undefined, auth: McpApiAuth): Promise<JsonRpcResponse> {
  if (params?.name !== TOOL_NAME) return error(id, -32602, 'Unknown tool');
  const args = (params.arguments ?? {}) as Record<string, unknown>;
  const method = typeof args.method === 'string' ? args.method.toUpperCase() : 'GET';
  if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(method)) return error(id, -32602, 'Unsupported method');
  const path = typeof args.path === 'string' ? args.path : '';
  if (!path.startsWith('/')) return error(id, -32602, 'path must start with /');
  const headers = buildMcpApiHeaders(auth);
  const body = args.body === undefined ? undefined : JSON.stringify(args.body);
  if (body !== undefined) headers['content-type'] = 'application/json';
  try {
    const response = await fetch(`${auth.baseUrl.replace(/\/$/, '')}${path}`, { method, headers, body });
    const text = await response.text();
    return ok(id, {
      content: [{ type: 'text', text: text || `HTTP ${response.status}` }],
      isError: !response.ok,
    });
  } catch (cause) {
    return ok(id, {
      content: [{ type: 'text', text: cause instanceof Error ? cause.message : String(cause) }],
      isError: true,
    });
  }
}

export function startMcpServer(): void {
  const auth = readMcpApiAuth();
  const lines = createInterface({ input: process.stdin });
  let chain = Promise.resolve();
  lines.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    chain = chain.then(async () => {
      let message: JsonRpcRequest;
      try {
        message = JSON.parse(trimmed) as JsonRpcRequest;
      } catch {
        process.stdout.write(`${JSON.stringify(error(null, -32700, 'Parse error'))}\n`);
        return;
      }
      const response = await handleMcpMessage(message, auth);
      if (response) process.stdout.write(`${JSON.stringify(response)}\n`);
    }).catch((cause) => {
      process.stderr.write(`${cause instanceof Error ? cause.message : String(cause)}\n`);
    });
  });
}

if (require.main === module) startMcpServer();
