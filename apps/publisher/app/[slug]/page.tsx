import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { resolveBlocks } from '@/lib/blocks';
import { resolveSeo, toMetadata } from '@/lib/seo';
import { getPages, normalizeHost, resolveSite } from '@/lib/site';
import { BlockRenderer } from '@/components/block-renderer';
import { JsonLd } from '@/components/json-ld';
import { SiteFrame } from '@/components/site-frame';

export const revalidate = 60;

async function load(slug: string) {
  const host = normalizeHost(headers().get('x-forwarded-host') ?? headers().get('host'));
  const site = await resolveSite(host);
  const page = site ? getPages(site).find((p) => p.slug === slug) : null;
  return { host, site, page };
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const { host, site, page } = await load(params.slug);
  if (!site || !page) return { title: 'Not found', robots: { index: false, follow: false } };
  return toMetadata(resolveSeo(site, page, host), site);
}

export default async function SitePage({ params }: { params: { slug: string } }) {
  const { host, site, page } = await load(params.slug);
  if (!site || !page) notFound();
  const seo = resolveSeo(site, page, host);
  return (
    <>
      <JsonLd data={seo.structuredData} />
      <SiteFrame site={site} host={host} topPositions={['content_top', 'inline']}>
        <article className="content">
          <div className="meta">{page.pageType}</div>
          <BlockRenderer blocks={resolveBlocks(site, page)} />
        </article>
      </SiteFrame>
    </>
  );
}
