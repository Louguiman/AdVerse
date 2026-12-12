import { createHash, randomBytes, randomUUID } from 'crypto';

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function generateRefreshToken(): { token: string; tokenHash: string; jti: string } {
  const jti = randomUUID();
  const secret = randomBytes(48).toString('base64url');
  const token = `${jti}.${secret}`;
  return { token, tokenHash: sha256(token), jti };
}

export function parseRefreshToken(token: string): { jti: string; secret: string } | null {
  const idx = token.indexOf('.');
  if (idx <= 0) return null;
  return { jti: token.slice(0, idx), secret: token.slice(idx + 1) };
}

export function refreshTtlMs(): number {
  const raw = process.env.JWT_REFRESH_TTL ?? '7d';
  const m = raw.match(/^(\d+)([smhd])$/);
  if (!m) return 7 * 24 * 60 * 60 * 1000;
  const n = Number(m[1]);
  const unit = m[2];
  const mult = unit === 's' ? 1000 : unit === 'm' ? 60000 : unit === 'h' ? 3600000 : 86400000;
  return n * mult;
}
