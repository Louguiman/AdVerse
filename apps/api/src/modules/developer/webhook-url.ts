import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { BadRequestException } from '@nestjs/common';

export async function assertSafeWebhookUrl(raw: string): Promise<void> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BadRequestException('Invalid webhook URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new BadRequestException('Webhook URL must use HTTP or HTTPS');
  if (url.username || url.password) throw new BadRequestException('Webhook URL must not include credentials');
  const allowPrivate = process.env.WEBHOOK_ALLOW_PRIVATE_URLS === 'true';
  if (!allowPrivate && url.protocol !== 'https:') throw new BadRequestException('Webhook URL must use HTTPS');
  if (allowPrivate) return;

  const hostname = url.hostname;
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) throw new BadRequestException('Webhook URL must not target localhost');
  let addresses: string[];
  if (isIP(hostname)) {
    addresses = [hostname];
  } else {
    try {
      addresses = (await lookup(hostname, { all: true })).map((row) => row.address);
    } catch {
      throw new BadRequestException('Webhook host could not be resolved');
    }
  }
  if (addresses.some(isPrivateAddress)) throw new BadRequestException('Webhook URL must not target a private network');
}

export function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const [a, b] = address.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224
      || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168)
      || (a === 100 && b >= 64 && b <= 127);
  }
  if (version === 6) {
    const lower = address.toLowerCase();
    return lower === '::' || lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:');
  }
  return false;
}
