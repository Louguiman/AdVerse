import Link from 'next/link';
import { getAffiliateHref, getAffiliateLinks, getPages, getPlacements } from '@/lib/site';
import type { PublishedSite } from '@/lib/site';
import { AdSlot } from './ad-slot';

type SiteFrameProps = {
  site: PublishedSite;
  host: string;
  topPositions?: string[];
  bottomPositions?: string[];
  children: React.ReactNode;
};

export function SiteFrame({ site, host, topPositions = ['hero', 'inline'], bottomPositions = ['content_bottom'], children }: SiteFrameProps) {
  const pages = getPages(site);
  const links = getAffiliateLinks(site);
  const renderAds = (positions: string[]) => positions.flatMap((position) =>
    getPlacements(site, position).map((p) => (
      <AdSlot key={p.key} slot={p.slot!} provider={p.provider} format={p.format} requiresConsent={p.requiresConsent} policyStatus={p.policyStatus} reportingUnit={p.reportingUnit} />
    )),
  );

  return (
    <main className="wrap" data-published-site="true" data-template={site.template?.key ?? site.type} data-config-version={site.publication?.configVersion ?? 1}>
      <header className="site-header">
        <Link className="brand" href="/">{site.name}</Link>
        <nav className="nav">
          {pages.filter((p) => p.slug !== 'home').map((p) => <Link key={p.slug} href={`/${p.slug}`}>{p.title}</Link>)}
        </nav>
      </header>
      {renderAds(topPositions)}
      {children}
      {renderAds(bottomPositions)}
      {links.length > 0 ? (
        <aside className="affiliate-disclosure" data-affiliate-disclosure="visible">
          <p>{site.monetization?.affiliate?.defaultDisclosure ?? 'Advertising disclosure: some links on this site are affiliate links.'}</p>
          <ul>{links.map((link) => <li key={link.token}><a data-affiliate-token={link.token} href={getAffiliateHref(link.token)} rel={link.rel ?? 'nofollow sponsored'}>{link.disclosureText}</a></li>)}</ul>
        </aside>
      ) : null}
      <footer className="footer">Powered by ADVERSE · v{site.publication?.configVersion ?? 1} · {host}</footer>
    </main>
  );
}
