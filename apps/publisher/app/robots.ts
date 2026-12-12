import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { normalizeHost, resolveSite } from '@/lib/site';

export default async function robots(): Promise<MetadataRoute.Robots> {
  const host = normalizeHost(headers().get('x-forwarded-host') ?? headers().get('host'));
  const site = await resolveSite(host);
  if (!site || !host) return { rules: [{ userAgent: '*', disallow: '/' }] };
  return {
    rules: [{ userAgent: '*', allow: '/' }],
    sitemap: `https://${host}/sitemap.xml`,
    host: `https://${host}`,
  };
}
