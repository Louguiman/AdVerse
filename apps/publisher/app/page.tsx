import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getHomeBlocks } from '@/lib/blocks';
import { resolveSeo, toMetadata } from '@/lib/seo';
import { getHomePage, normalizeHost, resolveSite } from '@/lib/site';
import { BlockRenderer } from '@/components/block-renderer';
import { JsonLd } from '@/components/json-ld';
import { SiteFrame } from '@/components/site-frame';

export const revalidate = 60;

async function load() {
  const host = normalizeHost(headers().get('x-forwarded-host') ?? headers().get('host'));
  const site = await resolveSite(host);
  return { host, site };
}

export async function generateMetadata(): Promise<Metadata> {
  const { host, site } = await load();
  if (!site) return { title: 'Not found', robots: { index: false, follow: false } };
  return toMetadata(resolveSeo(site, getHomePage(site), host), site);
}

export default async function HomePage() {
  const { host, site } = await load();
  if (!site) notFound();
  const seo = resolveSeo(site, getHomePage(site), host);
  return (
    <>
      <JsonLd data={seo.structuredData} />
      <SiteFrame site={site} host={host}>
        <div className="content"><BlockRenderer blocks={getHomeBlocks(site)} /></div>
      </SiteFrame>
    </>
  );
}
