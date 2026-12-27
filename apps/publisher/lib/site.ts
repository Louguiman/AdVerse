import { isRecord, record, records, safeColor, text } from './data';
import type { JsonRecord } from './data';

export type PublishedPage = {
  slug: string;
  title: string;
  pageType: string;
  seo?: JsonRecord;
  seoRecords?: JsonRecord[];
  content?: JsonRecord;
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

export type PublishedSnapshot = {
  config?: JsonRecord;
  template?: JsonRecord;
  theme?: JsonRecord;
  pages?: PublishedPage[];
  media?: JsonRecord[];
  contentItems?: JsonRecord[];
  seoRecords?: JsonRecord[];
};

export type PublishedSite = {
  hostname: string;
  assetId?: string;
  name: string;
  slug?: string;
  type: string;
  primaryLocale?: string | null;
  siteConfig?: JsonRecord;
  seoConfig?: JsonRecord;
  template?: JsonRecord | null;
  capabilities?: JsonRecord[];
  theme?: { key?: string; name?: string; tokens?: JsonRecord; blueprint?: JsonRecord } | null;
  media?: JsonRecord[];
  seoRecords?: JsonRecord[];
  publication: { configVersion: number; publishedAt?: string; snapshot?: PublishedSnapshot };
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

export function getSnapshot(site: PublishedSite): PublishedSnapshot {
  return site.publication?.snapshot ?? {};
}

export function getPages(site: PublishedSite): PublishedPage[] {
  const pages = site.pages ?? getSnapshot(site).pages ?? [];
  return [...pages].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

export function getHomePage(site: PublishedSite): PublishedPage | undefined {
  const pages = getPages(site);
  return pages.find((p) => p.slug === 'home' || p.pageType === 'home') ?? pages[0];
}

export function getSiteConfig(site: PublishedSite): JsonRecord {
  const snapshotConfig = getSnapshot(site).config;
  const inner = snapshotConfig && isRecord(snapshotConfig.config) ? record(snapshotConfig.config.config) : {};
  return { ...record(site.siteConfig), ...record(snapshotConfig), ...inner };
}

export function getThemeBlueprint(site: PublishedSite): JsonRecord {
  return { ...record(site.theme?.blueprint), ...record(getSnapshot(site).theme && record(getSnapshot(site).theme).blueprint) };
}

const COLOR_TOKENS = new Set(['brand', 'accent', 'bg', 'fg', 'background', 'foreground', 'muted', 'card', 'surface', 'border']);

export function getThemeTokens(site: PublishedSite): Record<string, string> {
  const merged = { ...record(site.theme?.tokens), ...record(record(getSnapshot(site).theme).tokens) };
  const tokens: Record<string, string> = {};
  for (const [key, value] of Object.entries(merged)) {
    if (!COLOR_TOKENS.has(key)) continue;
    const color = safeColor(value);
    if (color) tokens[`--theme-${key}`] = color;
  }
  return tokens;
}

export function getTemplateKey(site: PublishedSite): string {
  const raw = text(site.template?.key ?? record(getSnapshot(site).template).key ?? site.type).toLowerCase().replace(/[\s_]+/g, '-');
  const allowed = ['blog', 'magazine', 'directory', 'tool', 'portal', 'marketplace', 'knowledge-base'];
  return allowed.includes(raw) ? raw : 'blog';
}

export function getMedia(site: PublishedSite): JsonRecord[] {
  const media = site.media ?? getSnapshot(site).media ?? [];
  return records(media).filter((item) => item.status === undefined || item.status === 'ready');
}

export function getContentItems(site: PublishedSite): JsonRecord[] {
  return records(getSnapshot(site).contentItems);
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
