import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import type { Metadata } from 'next';
import { getAffiliateHref, getAffiliateLinks, getPages, getPlacements, normalizeHost, resolveSite } from '@/lib/site';
import { AdSlot } from '@/components/ad-slot';

export const revalidate = 60;

async function load(slug: string) {
  const host = normalizeHost(headers().get('x-forwarded-host') ?? headers().get('host'));
  const site = await resolveSite(host);
  const page = site ? getPages(site).find((p) => p.slug === slug) : null;
  return { host, site, page };
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const { host, site, page } = await load(params.slug);
  if (!site || !page) return { title: 'Not found' };
  const seo = (page.seo ?? {}) as Record<string, unknown>;
  const title = String(seo.title ?? `${page.title} | ${site.name}`);
  const description = String(seo.description ?? (site.seoConfig as any)?.description ?? page.title);
  const url = host ? `https://${host}/${page.slug}` : undefined;
  return { title, description, alternates: url ? { canonical: url } : undefined, openGraph: { title, description, type: 'article', url, siteName: site.name } };
}

export default async function SitePage({ params }: { params: { slug: string } }) {
  const { host, site, page } = await load(params.slug);
  if (!site || !page) notFound();
  const pages = getPages(site);
  const blocks = (page.content?.blocks as Array<Record<string, unknown>> | undefined) ?? [];

  return (
    <main className="wrap">
      <header className="site-header">
        <Link className="brand" href="/">{site.name}</Link>
        <nav className="nav">{pages.filter((p) => p.slug !== 'home').map((p) => <Link key={p.slug} href={`/${p.slug}`}>{p.title}</Link>)}</nav>
      </header>
      <article className="content">
        <div className="meta">{page.pageType}</div>
        <h1>{page.title}</h1>
        {getPlacements(site, 'content_top').map((p) => <AdSlot key={p.key} slot={p.slot!} provider={p.provider} format={p.format} requiresConsent={p.requiresConsent} policyStatus={p.policyStatus} reportingUnit={p.reportingUnit} />)}
        {blocks.length > 0 ? blocks.map((b, i) => (
          <section key={i}>
            {b.title ? <h2>{String(b.title)}</h2> : null}
            {b.body ? <p>{String(b.body)}</p> : null}
            {b.html ? <div dangerouslySetInnerHTML={{ __html: String(b.html) }} /> : null}
          </section>
        )) : <p>{String((page.content as any)?.body ?? (page.seo as any)?.description ?? 'No content yet.')}</p>}
        {getPlacements(site, 'content_bottom').map((p) => <AdSlot key={p.key} slot={p.slot!} provider={p.provider} format={p.format} requiresConsent={p.requiresConsent} policyStatus={p.policyStatus} reportingUnit={p.reportingUnit} />)}
        {getAffiliateLinks(site).length > 0 ? (
          <aside className="affiliate-disclosure" data-affiliate-disclosure="visible">
            <p>{site.monetization?.affiliate?.defaultDisclosure ?? 'Advertising disclosure: some links on this site are affiliate links.'}</p>
            <ul>{getAffiliateLinks(site).map((link) => <li key={link.token}><a data-affiliate-token={link.token} href={getAffiliateHref(link.token)} rel={link.rel ?? 'nofollow sponsored'}>{link.disclosureText}</a></li>)}</ul>
          </aside>
        ) : null}
      </article>
      <footer className="footer">Powered by ADVERSE · v{site.publication?.configVersion ?? 1} · {host}</footer>
    </main>
  );
}
