import { createHash, randomBytes } from 'node:crypto';
import type { Request } from 'express';

export interface ApiKeyPrincipal {
  id: string;
  workspaceId: string;
  scopes: string[];
}

export function hashApiKey(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function generateApiKey(): { token: string; keyPrefix: string; keyHash: string } {
  const token = `adv_${randomBytes(24).toString('base64url')}`;
  return { token, keyPrefix: token.slice(0, 12), keyHash: hashApiKey(token) };
}

export function extractApiKey(request: Pick<Request, 'headers'>): string | null {
  const header = request.headers['x-api-key'];
  if (typeof header === 'string' && header.trim()) return header.trim();
  const authorization = request.headers.authorization;
  if (typeof authorization === 'string' && authorization.startsWith('Bearer ')) {
    const token = authorization.slice(7).trim();
    if (token.startsWith('adv_')) return token;
  }
  return null;
}
