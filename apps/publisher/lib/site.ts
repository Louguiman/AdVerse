export type PublishedPage = {
  slug: string;
  title: string;
  pageType: string;
  seo?: Record<string, unknown>;
  content?: Record<string, unknown>;
  sortOrder?: number;
};

export type MonetizationPlacement = {
  key: string;
  provider?: string;
  slot?: string;
  format?: string;
  position?: string;
  enabled?: boolean;
  requiresConsent?: boolean;
  policyStatus?: string;
  reportingUnit?: string;
};

export type AffiliateLink = {
  token: string;
  disclosureText: string;
  requiresDisclosure?: boolean;
  rel?: string;
};

export type PublishedSite = {
  hostname: string;
  assetId: string;
  name: string;
  slug: string;
  type: string;
  primaryLocale?: string | null;
  siteConfig?: Record<string, unknown>;
  seoConfig?: Record<string, unknown>;
  theme?: { key: string; name: string; tokens?: Record<string, unknown>; blueprint?: Record<string, unknown> } | null;
  publication: { configVersion: number; publishedAt?: string; snapshot?: { pages?: PublishedPage[] } };
  pages?: PublishedPage[];
  monetization?: { placements?: MonetizationPlacement[]; affiliate?: { defaultDisclosure?: string; links?: AffiliateLink[] } };
};

const API_BASE = process.env.ADVERSE_API_BASE_URL ?? 'http://127.0.0.1:3000/api/v1';

export function normalizeHost(raw: string | null | undefined): string {
  const host = (raw ?? '').trim().toLowerCase();
  if (!host) return '';
  // strip port
  return host.split(':')[0].replace(/\.$/, '');
}

export async function resolveSite(host: string): Promise<PublishedSite | null> {
  const normalized = normalizeHost(host);
  if (!normalized) return null;
  const res = await fetch(`${API_BASE}/public/site/resolve?host=${encodeURIComponent(normalized)}`, {
    next: { revalidate: 60 },
    headers: { accept: 'application/json' },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`resolve_failed:${res.status}`);
  return (await res.json()) as PublishedSite;
}

export function getPages(site: PublishedSite): PublishedPage[] {
  const pages = site.pages ?? site.publication?.snapshot?.pages ?? [];
  return [...pages].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

export function getPlacements(site: PublishedSite, position: string): MonetizationPlacement[] {
  const placements = site.monetization?.placements ?? [];
  return placements.filter((p) => p && p.enabled !== false && (p.position ?? 'inline') === position && typeof p.slot === 'string' && p.slot.length > 0);
}

export function getAffiliateLinks(site: PublishedSite): AffiliateLink[] {
  const links = site.monetization?.affiliate?.links ?? [];
  return links.filter((link) => link && typeof link.token === 'string' && link.token.length > 0 && typeof link.disclosureText === 'string' && link.disclosureText.length > 0);
}

export function getAffiliateHref(token: string): string {
  return `${API_BASE.replace(/\/$/, '')}/public/go/${encodeURIComponent(token)}`;
}
