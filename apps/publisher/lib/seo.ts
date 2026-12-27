import type { Metadata } from 'next';
import { isRecord, plainText, record, records, safeHref, text, validIsoDate } from './data';
import type { JsonRecord } from './data';
import { getHomePage, getPages, getTemplateKey } from './site';
import type { PublishedPage, PublishedSite } from './site';

export type ResolvedSeo = {
  title: string;
  description: string;
  canonical: string;
  robots: { index: boolean; follow: boolean };
  structuredData: JsonRecord[];
  openGraphType: 'website' | 'article';
  locale?: string;
};

const CHANGE_FREQUENCIES = new Set(['always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never']);

function sortedSeoRecords(value: unknown): JsonRecord[] {
  return records(value).sort((a, b) => Number(b.version ?? 0) - Number(a.version ?? 0));
}

function collectStructuredData(sources: JsonRecord[]): JsonRecord[] {
  const out: JsonRecord[] = [];
  for (const source of sources) {
    let raw = source.structuredData;
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw);
      } catch {
        continue;
      }
    }
    const entries = Array.isArray(raw) ? raw : [raw];
    for (const entry of entries) {
      if (isRecord(entry)) out.push({ '@context': 'https://schema.org', ...entry });
    }
  }
  return out;
}

function parseRobots(value: unknown): { index: boolean; follow: boolean } {
  if (isRecord(value)) return { index: value.index !== false, follow: value.follow !== false };
  const raw = text(value).toLowerCase();
  return { index: !raw.includes('noindex'), follow: !raw.includes('nofollow') };
}

function pageUrl(host: string, page?: PublishedPage): string {
  if (!page || page.slug === 'home' || page.pageType === 'home') return `https://${host}/`;
  return `https://${host}/${page.slug}`;
}

export function resolveSeo(site: PublishedSite, page: PublishedPage | undefined, host: string): ResolvedSeo {
  const pageSeo = sortedSeoRecords(page?.seoRecords);
  const siteSeo = sortedSeoRecords(site.seoRecords);
  const siteConfig = record(site.seoConfig);
  const pageConfig = record(page?.seo);
  const sources = [...pageSeo, pageConfig, ...siteSeo, siteConfig];

  const field = (keys: string[]): unknown => {
    for (const source of sources) {
      for (const key of keys) {
        if (source[key] !== undefined && source[key] !== null && text(source[key])) return source[key];
      }
    }
    return undefined;
  };

  const defaultTitle = page ? `${page.title} | ${site.name}` : text(siteConfig.title, site.name);
  const defaultDescription = text(siteConfig.description, `Published by ${site.name}`);
  const title = plainText(field(['title', 'headline']), defaultTitle);
  const description = plainText(field(['description', 'metaDescription']), defaultDescription);
  const canonical = safeHref(field(['canonicalUrl', 'canonical'])) ?? pageUrl(host, page);
  const robots = parseRobots(field(['robots']));
  const locale = text(site.primaryLocale) || undefined;
  const publishedAt = validIsoDate(page ? page.content?.publishedAt : site.publication?.publishedAt);
  const template = getTemplateKey(site);
  const isArticle = Boolean(page) && (['article', 'post', 'blog', 'story'].includes(page?.pageType ?? '') || template === 'blog' || template === 'magazine');

  const structuredData = collectStructuredData([...siteSeo, siteConfig, ...pageSeo, pageConfig]);
  structuredData.push({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `https://${host}/#website`,
    name: site.name,
    url: `https://${host}/`,
    inLanguage: locale,
    publisher: { '@type': 'Organization', name: site.name },
  });
  structuredData.push({
    '@context': 'https://schema.org',
    '@type': isArticle ? 'Article' : 'WebPage',
    '@id': `${canonical}#webpage`,
    url: canonical,
    name: title,
    headline: title,
    description,
    isPartOf: { '@id': `https://${host}/#website` },
    ...(publishedAt && isArticle ? { datePublished: publishedAt } : {}),
  });

  return { title, description, canonical, robots, structuredData, openGraphType: isArticle ? 'article' : 'website', locale };
}

export function toMetadata(seo: ResolvedSeo, site: PublishedSite): Metadata {
  return {
    title: seo.title,
    description: seo.description,
    alternates: { canonical: seo.canonical },
    robots: seo.robots,
    openGraph: {
      title: seo.title,
      description: seo.description,
      url: seo.canonical,
      siteName: site.name,
      type: seo.openGraphType,
      locale: seo.locale,
    },
    twitter: { card: 'summary_large_image', title: seo.title, description: seo.description },
  };
}

export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export type SitemapEntry = {
  url: string;
  lastModified?: string;
  changeFrequency?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
  priority?: number;
};

export function buildSitemap(site: PublishedSite, host: string): SitemapEntry[] {
  if (!host) return [];
  const home = getHomePage(site);
  const pages = [home, ...getPages(site).filter((p) => p.slug !== home?.slug)].filter((page): page is PublishedPage => Boolean(page));
  const lastModified = validIsoDate(site.publication?.publishedAt);
  return pages.flatMap((page) => {
    const seo = resolveSeo(site, page, host);
    if (!seo.robots.index) return [];
    const metadata = { ...record(site.seoConfig), ...record(page.seo) };
    const rawFrequency = text(metadata.changeFrequency ?? metadata.changefreq).toLowerCase();
    const changeFrequency = CHANGE_FREQUENCIES.has(rawFrequency) ? (rawFrequency as SitemapEntry['changeFrequency']) : 'weekly';
    const rawPriority = Number(metadata.priority);
    const priority = Number.isFinite(rawPriority) && rawPriority >= 0 && rawPriority <= 1 ? rawPriority : (page.slug === 'home' ? 1 : 0.7);
    return [{ url: seo.canonical, lastModified, changeFrequency, priority }];
  });
}

export function buildRobots(site: PublishedSite, host: string): { rules: Array<{ userAgent: string; allow?: string; disallow?: string | string[] }>; sitemap?: string; host?: string } {
  if (!host || !resolveSeo(site, undefined, host).robots.index) return { rules: [{ userAgent: '*', disallow: '/' }] };
  const disallowed = getPages(site).filter((page) => page.slug !== 'home' && !resolveSeo(site, page, host).robots.index).map((page) => `/${page.slug}`);
  return {
    rules: [{ userAgent: '*', allow: '/', ...(disallowed.length > 0 ? { disallow: disallowed } : {}) }],
    sitemap: `https://${host}/sitemap.xml`,
    host: `https://${host}`,
  };
}
