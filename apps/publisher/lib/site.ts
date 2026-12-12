export type PublishedPage = { slug: string; title: string; pageType: string; seo?: Record<string, unknown>; content?: Record<string, unknown>; sortOrder?: number };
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
};

const API_BASE = process.env.ADVERSE_API_BASE_URL ?? 'http://127.0.0.1:3000/api/v1';

export async function resolveSite(host: string): Promise<PublishedSite | null> {
  const res = await fetch(`${API_BASE}/public/site/resolve?host=${encodeURIComponent(host)}`, {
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
