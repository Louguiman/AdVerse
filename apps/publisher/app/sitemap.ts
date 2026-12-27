import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { buildSitemap } from '@/lib/seo';
import { normalizeHost, resolveSite } from '@/lib/site';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const host = normalizeHost(headers().get('x-forwarded-host') ?? headers().get('host'));
  const site = await resolveSite(host);
  if (!site || !host) return [];
  return buildSitemap(site, host) as MetadataRoute.Sitemap;
}
