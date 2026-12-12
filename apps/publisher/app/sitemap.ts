import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { getPages, normalizeHost, resolveSite } from '@/lib/site';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const host = normalizeHost(headers().get('x-forwarded-host') ?? headers().get('host'));
  const site = await resolveSite(host);
  if (!site || !host) return [];
  const base = `https://${host}`;
  const pages = getPages(site).filter((p) => p.slug !== 'home');
  return [
    { url: `${base}/`, changeFrequency: 'daily', priority: 1 },
    ...pages.map((p) => ({ url: `${base}/${p.slug}`, changeFrequency: 'weekly' as const, priority: 0.7 })),
  ];
}
