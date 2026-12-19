import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import type { Metadata } from 'next';
import { getAffiliateHref, getAffiliateLinks, getPages, getPlacements, normalizeHost, resolveSite } from '@/lib/site';
import { AdSlot } from '@/components/ad-slot';

export const revalidate = 60;

async function load() {
  const host = normalizeHost(headers().get('x-forwarded-host') ?? headers().get('host'));
  const site = await resolveSite(host);
  return { host, site };
}

export async function generateMetadata(): Promise<Metadata> {
  const { host, site } = await load();
  if (!site) return { title: 'Not found' };
  const seo = (site.seoConfig ?? {}) as Record<string, unknown>;
  const title = String(seo.title ?? site.name);
  const description = String(seo.description ?? `Published by ADVERSE`);
  return {
    title,
    description,
    alternates: host ? { canonical: `https://${host}/` } : undefined,
    openGraph: { title, description, type: 'website', url: host ? `https://${host}/` : undefined, siteName: site.name },
  };
}

export default async function HomePage() {
  const { host, site } = await load();
  if (!site) notFound();
  const pages = getPages(site);
  const home = pages.find((p) => p.slug === 'home' || p.pageType === 'home') ?? pages[0];
  const blocks = (home?.content?.blocks as Array<Record<string, unknown>> | undefined) ?? [];
  const hero = blocks.find((b) => b.type === 'hero');
  const heroTitle = String(hero?.title ?? home?.title ?? site.name);
  const heroBody = String(hero?.body ?? (site.seoConfig as any)?.description ?? `Independent publication for ${site.primaryLocale ?? 'global'} audiences.`);

  return (
    <main className="wrap">
      <header className="site-header">
        <Link className="brand" href="/">{site.name}</Link>
        <nav className="nav">
          {pages.filter((p) => p.slug !== 'home').map((p) => <Link key={p.slug} href={`/${p.slug}`}>{p.title}</Link>)}
        </nav>
      </header>
      <section className="hero">
        <div className="badge">{site.type}</div>
        <h1>{heroTitle}</h1>
        <p className="lead">{heroBody}</p>
        {getPlacements(site, 'hero').map((p) => <AdSlot key={p.key} slot={p.slot!} provider={p.provider} format={p.format} requiresConsent={p.requiresConsent} policyStatus={p.policyStatus} reportingUnit={p.reportingUnit} />)}
      </section>
      {getPlacements(site, 'inline').map((p) => <AdSlot key={p.key} slot={p.slot!} provider={p.provider} format={p.format} requiresConsent={p.requiresConsent} policyStatus={p.policyStatus} reportingUnit={p.reportingUnit} />)}
      {pages.length > 0 ? (
        <section className="grid">
          {pages.filter((p) => p.slug !== 'home').map((p) => (
            <article key={p.slug} className="card">
              <div className="meta">{p.pageType}</div>
              <h3><Link href={`/${p.slug}`}>{p.title}</Link></h3>
              <p>{String((p.seo as any)?.description ?? (p.content as any)?.excerpt ?? 'Published page.')}</p>
            </article>
          ))}
        </section>
      ) : <p className="empty">No published pages yet.</p>}
      {getAffiliateLinks(site).length > 0 ? (
        <aside className="affiliate-disclosure" data-affiliate-disclosure="visible">
          <p>{site.monetization?.affiliate?.defaultDisclosure ?? 'Advertising disclosure: some links on this site are affiliate links.'}</p>
          <ul>{getAffiliateLinks(site).map((link) => <li key={link.token}><a data-affiliate-token={link.token} href={getAffiliateHref(link.token)} rel={link.rel ?? 'nofollow sponsored'}>{link.disclosureText}</a></li>)}</ul>
        </aside>
      ) : null}
      <footer className="footer">Powered by ADVERSE · v{site.publication?.configVersion ?? 1} · {host}</footer>
    </main>
  );
}
