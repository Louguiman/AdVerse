import { createHmac, timingSafeEqual } from 'node:crypto';

export const name = '@adverse/integration-sdk';

export function signWebhookPayload(secret: string, timestamp: string, body: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

export function verifyWebhookSignature(input: {
  secret: string;
  timestamp: string;
  body: string;
  signature: string;
  toleranceSeconds?: number;
}): boolean {
  const timestamp = Number(input.timestamp);
  if (!Number.isFinite(timestamp)) return false;
  const tolerance = input.toleranceSeconds ?? 300;
  if (Math.abs(Math.floor(Date.now() / 1000) - timestamp) > tolerance) return false;
  const expected = signWebhookPayload(input.secret, input.timestamp, input.body);
  const provided = input.signature.startsWith('v1=') ? input.signature.slice(3) : input.signature;
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
}


export interface AdverseClientOptions {
  baseUrl: string;
  accessToken?: string;
  apiKey?: string;
  workspaceId?: string;
  fetchImpl?: typeof fetch;
}

export interface AdverseRequestOptions {
  path: string;
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
}

export class AdverseApiError extends Error {
  constructor(readonly status: number, readonly body: string) {
    super(`ADVERSE API ${status}: ${body.slice(0, 240)}`);
  }
}

export class AdverseClient {
  constructor(private readonly options: AdverseClientOptions) {
    if (!options.accessToken && !options.apiKey) throw new Error('accessToken or apiKey is required');
  }

  async request<T>(input: AdverseRequestOptions): Promise<T> {
    const headers = new Headers(input.headers);
    headers.set('accept', 'application/json');
    if (input.body !== undefined && !headers.has('content-type')) headers.set('content-type', 'application/json');
    if (this.options.apiKey) headers.set('x-api-key', this.options.apiKey);
    else if (this.options.accessToken) headers.set('authorization', `Bearer ${this.options.accessToken}`);
    if (this.options.workspaceId) headers.set('x-workspace-id', this.options.workspaceId);
    const fetchImpl = this.options.fetchImpl ?? fetch;
    const response = await fetchImpl(`${this.options.baseUrl.replace(/\/$/, '')}${input.path}`, {
      method: input.method ?? (input.body === undefined ? 'GET' : 'POST'),
      headers,
      body: input.body === undefined ? undefined : JSON.stringify(input.body),
    });
    if (!response.ok) throw new AdverseApiError(response.status, await response.text());
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }
}
