import { firstText, firstValue, plainText, record, records, safeDimension, safeHref, slug, strings, text } from './data';
import type { JsonRecord } from './data';
import { getContentItems, getHomePage, getMedia, getPages, getSiteConfig, getTemplateKey, getThemeBlueprint } from './site';
import type { PublishedPage, PublishedSite } from './site';

export type TemplateKey = 'blog' | 'magazine' | 'directory' | 'tool' | 'portal' | 'marketplace' | 'knowledge-base';
export type BlockType =
  | 'hero'
  | 'rich_text'
  | 'feature_grid'
  | 'article_list'
  | 'directory'
  | 'tool_panel'
  | 'portal_links'
  | 'marketplace_listings'
  | 'knowledge_tree'
  | 'media_gallery';

export type BlockItem = {
  title: string;
  body: string;
  href?: string;
  meta?: string;
  price?: string;
};

export type BlockGroup = { title: string; items: BlockItem[] };
export type MediaItem = { src: string; alt: string; width?: number; height?: number };
export type ToolAction = { label: string; href: string; param: string };

export type ResolvedBlock = {
  type: BlockType;
  key: string;
  title?: string;
  body?: string;
  eyebrow?: string;
  cta?: { label: string; href: string };
  items?: BlockItem[];
  groups?: BlockGroup[];
  action?: ToolAction;
  media?: MediaItem[];
};

const TYPE_ALIASES: Record<string, BlockType> = {
  hero: 'hero',
  header: 'hero',
  banner: 'hero',
  text: 'rich_text',
  richtext: 'rich_text',
  rich_text: 'rich_text',
  paragraph: 'rich_text',
  section: 'rich_text',
  cards: 'feature_grid',
  grid: 'feature_grid',
  features: 'feature_grid',
  feature_grid: 'feature_grid',
  articles: 'article_list',
  posts: 'article_list',
  feed: 'article_list',
  article_list: 'article_list',
  directory: 'directory',
  tool: 'tool_panel',
  widget: 'tool_panel',
  tool_panel: 'tool_panel',
  portal: 'portal_links',
  links: 'portal_links',
  portal_links: 'portal_links',
  marketplace: 'marketplace_listings',
  products: 'marketplace_listings',
  listings: 'marketplace_listings',
  marketplace_listings: 'marketplace_listings',
  knowledge: 'knowledge_tree',
  docs: 'knowledge_tree',
  topics: 'knowledge_tree',
  knowledge_tree: 'knowledge_tree',
  media: 'media_gallery',
  gallery: 'media_gallery',
  media_gallery: 'media_gallery',
};

const DEFAULT_ORDER: Record<TemplateKey, BlockType[]> = {
  blog: ['hero', 'article_list', 'feature_grid', 'rich_text', 'media_gallery'],
  magazine: ['hero', 'feature_grid', 'article_list', 'rich_text', 'media_gallery'],
  directory: ['hero', 'directory', 'feature_grid', 'rich_text'],
  tool: ['hero', 'tool_panel', 'feature_grid', 'rich_text'],
  portal: ['hero', 'portal_links', 'article_list', 'feature_grid'],
  marketplace: ['hero', 'marketplace_listings', 'feature_grid', 'rich_text'],
  'knowledge-base': ['hero', 'knowledge_tree', 'article_list', 'rich_text'],
};

const CAPABILITY_BLOCKS: Record<string, BlockType> = {
  media: 'media_gallery',
  directory: 'directory',
  marketplace: 'marketplace_listings',
  tool: 'tool_panel',
  portal: 'portal_links',
  'knowledge-base': 'knowledge_tree',
};

type BlockContext = {
  site: PublishedSite;
  page: PublishedPage;
  template: TemplateKey;
  pages: PublishedPage[];
  config: JsonRecord;
  blueprint: JsonRecord;
  content: JsonRecord;
  pageConfig: JsonRecord;
  contentItems: JsonRecord[];
  media: MediaItem[];
};

function normalizeType(value: unknown, fallback?: BlockType): BlockType | undefined {
  const key = slug(value).replace(/-/g, '_');
  if (!key) return fallback;
  return TYPE_ALIASES[key] ?? TYPE_ALIASES[slug(value)] ?? fallback;
}

function toItem(value: unknown, fallbackHref?: string): BlockItem | null {
  const source = record(value);
  const title = plainText(firstValue(source, ['title', 'name', 'label', 'heading']));
  const body = plainText(firstValue(source, ['body', 'description', 'excerpt', 'summary', 'content']));
  const href = firstValue(source, ['href', 'url', 'link', 'target', 'path']);
  const resolvedHref = href ? safeHref(href) ?? undefined : fallbackHref;
  const meta = plainText(firstValue(source, ['meta', 'category', 'tag', 'type', 'date']));
  const price = plainText(firstValue(source, ['price', 'amount']));
  if (!title && !body && !resolvedHref) return null;
  return { title: title || body || resolvedHref || 'Untitled', body, href: resolvedHref, meta: meta || undefined, price: price || undefined };
}

function toItems(value: unknown, fallbackHref?: string): BlockItem[] {
  if (Array.isArray(value)) return value.map((entry) => toItem(entry, fallbackHref)).filter((entry): entry is BlockItem => entry !== null);
  if (record(value) && !Array.isArray(value)) {
    return Object.entries(record(value)).map(([key, entry]) => toItem(record(entry)?.title ? entry : { title: key.replace(/[-_]+/g, ' '), ...record(entry) }, fallbackHref))
      .filter((entry): entry is BlockItem => entry !== null);
  }
  return [];
}

function toGroups(value: unknown): BlockGroup[] {
  const source = Array.isArray(value) ? records(value).map((entry, index) => ({
    title: firstText(entry, ['title', 'name', 'group', 'label'], `Group ${index + 1}`),
    raw: firstValue(entry, ['items', 'links', 'pages', 'entries', 'children']) ?? [],
  })) : Object.entries(record(value)).map(([key, raw]) => ({ title: key.replace(/[-_]+/g, ' '), raw }));
  return source.map((group) => ({ title: plainText(group.title), items: toItems(group.raw) })).filter((group) => group.items.length > 0);
}

function groupedItems(items: BlockItem[]): BlockGroup[] {
  const groups = new Map<string, BlockItem[]>();
  for (const item of items) {
    const title = item.meta || 'Pages';
    const existing = groups.get(title) ?? [];
    existing.push(item);
    groups.set(title, existing);
  }
  return [...groups.entries()].map(([title, entries]) => ({ title, items: entries }));
}

function toMedia(value: unknown): MediaItem[] {
  return records(value).map((entry): MediaItem | null => {
    const src = safeHref(firstValue(entry, ['cdnUrl', 'url', 'src']));
    if (!src || (!src.startsWith('https://') && !src.startsWith('/'))) return null;
    return {
      src,
      alt: plainText(firstValue(entry, ['alt', 'title', 'name']), 'Media'),
      width: safeDimension(entry.width),
      height: safeDimension(entry.height),
    };
  }).filter((item): item is MediaItem => item !== null);
}

function pageItem(page: PublishedPage): BlockItem {
  const content = record(page.content);
  const seo = record(page.seo);
  return {
    title: page.title,
    body: plainText(firstValue(content, ['excerpt', 'summary', 'description', 'body']) ?? firstValue(seo, ['description']), 'Published page.'),
    href: page.slug === 'home' ? '/' : `/${page.slug}`,
    meta: page.pageType || undefined,
  };
}

function firstConfiguredItems(ctx: BlockContext, keys: string[], fallback: BlockItem[]): BlockItem[] {
  for (const source of [ctx.content, ctx.pageConfig, ctx.config, ctx.blueprint]) {
    for (const key of keys) {
      const items = toItems(source[key]);
      if (items.length > 0) return items;
    }
  }
  return fallback;
}

function firstConfiguredGroups(ctx: BlockContext, keys: string[], fallback: BlockGroup[]): BlockGroup[] {
  for (const source of [ctx.content, ctx.pageConfig, ctx.config, ctx.blueprint]) {
    for (const key of keys) {
      const groups = toGroups(source[key]);
      if (groups.length > 0) return groups;
    }
  }
  return fallback;
}

function configuredRecord(ctx: BlockContext, keys: string[]): JsonRecord {
  for (const source of [ctx.content, ctx.pageConfig, ctx.config, ctx.blueprint]) {
    for (const key of keys) {
      if (record(source[key])) return record(source[key]);
    }
  }
  return record({});
}

function defaultBlock(type: BlockType, ctx: BlockContext): ResolvedBlock | null {
  const otherPages = ctx.pages.filter((p) => p.slug !== ctx.page.slug && p.slug !== 'home');
  const pageItems = otherPages.map(pageItem);
  const configuredTitle = firstText(ctx.content, ['sectionTitle', 'heading']);

  switch (type) {
    case 'hero': {
      const hero = configuredRecord(ctx, ['hero']);
      const description = firstText(hero, ['description', 'body', 'lead']) || firstText(record(ctx.page.seo), ['description']) || firstText(ctx.config, ['description'], `Published by ${ctx.site.name}`);
      return {
        type,
        key: type,
        eyebrow: firstText(hero, ['eyebrow', 'badge', 'category'], ctx.template),
        title: firstText(hero, ['title', 'headline'], ctx.page.title || ctx.site.name),
        body: plainText(description),
        cta: (() => {
          const href = safeHref(firstValue(hero, ['ctaHref', 'href', 'url']));
          const label = firstText(hero, ['ctaLabel', 'cta']);
          return href && label ? { label, href } : undefined;
        })(),
      };
    }
    case 'rich_text': {
      const body = plainText(firstValue(ctx.content, ['body', 'text', 'description']) ?? firstValue(record(ctx.page.seo), ['description']) ?? ctx.contentItems[0]?.body);
      if (!body) return null;
      return { type, key: type, title: configuredTitle || undefined, body };
    }
    case 'feature_grid': {
      const items = firstConfiguredItems(ctx, ['features', 'cards', 'highlights', 'items'], pageItems);
      if (items.length === 0) return null;
      return { type, key: type, title: firstText(ctx.content, ['featuresTitle', 'sectionTitle'], 'Featured'), items };
    }
    case 'article_list': {
      const items = firstConfiguredItems(ctx, ['articles', 'posts', 'entries'], ctx.contentItems.length > 0 ? toItems(ctx.contentItems) : pageItems);
      if (items.length === 0) return null;
      return { type, key: type, title: firstText(ctx.content, ['articlesTitle', 'sectionTitle'], 'Latest'), items };
    }
    case 'directory': {
      const items = firstConfiguredItems(ctx, ['directory', 'entries', 'items', 'listings'], pageItems);
      if (items.length === 0) return null;
      const categories = strings(firstValue(ctx.content, ['categories', 'tags']));
      return {
        type,
        key: type,
        title: firstText(ctx.content, ['directoryTitle', 'sectionTitle'], 'Directory'),
        items: categories.length > 0 ? items.filter((item) => item.meta && categories.includes(item.meta)) || items : items,
      };
    }
    case 'tool_panel': {
      const tool = configuredRecord(ctx, ['tool', 'widget']);
      const href = safeHref(firstValue(tool, ['actionUrl', 'action', 'url', 'endpoint']));
      const param = slug(firstValue(tool, ['param', 'inputName'])) || 'q';
      return {
        type,
        key: type,
        title: firstText(tool, ['name', 'title', 'label'], ctx.page.title || ctx.site.name),
        body: plainText(firstValue(tool, ['description', 'body', 'help'])),
        action: href ? { label: firstText(tool, ['cta', 'buttonLabel', 'actionLabel'], 'Run'), href, param } : undefined,
      };
    }
    case 'portal_links': {
      const groups = firstConfiguredGroups(ctx, ['groups', 'portal', 'links'], groupedItems(otherPages.map(pageItem)));
      if (groups.length === 0) return null;
      return { type, key: type, title: firstText(ctx.content, ['portalTitle', 'sectionTitle'], 'Portal'), groups };
    }
    case 'marketplace_listings': {
      const items = firstConfiguredItems(ctx, ['products', 'listings', 'items'], toItems(ctx.contentItems));
      if (items.length === 0) return null;
      return { type, key: type, title: firstText(ctx.content, ['marketplaceTitle', 'sectionTitle'], 'Listings'), items };
    }
    case 'knowledge_tree': {
      const groups = firstConfiguredGroups(ctx, ['sections', 'topics', 'knowledgeBase'], groupedItems(otherPages.map(pageItem)));
      if (groups.length === 0) return null;
      return { type, key: type, title: firstText(ctx.content, ['knowledgeTitle', 'sectionTitle'], 'Knowledge base'), groups };
    }
    case 'media_gallery': {
      const items = ctx.media.length > 0 ? ctx.media : toMedia(ctx.content.media ?? ctx.config.media);
      if (items.length === 0) return null;
      return { type, key: type, title: firstText(ctx.content, ['galleryTitle', 'sectionTitle'], 'Media'), media: items.slice(0, 12) };
    }
  }
}

function descriptorToBlock(descriptor: JsonRecord, ctx: BlockContext): ResolvedBlock | null {
  const inferred: BlockType | undefined = descriptor.sections || descriptor.topics
    ? 'knowledge_tree'
    : descriptor.groups
      ? 'portal_links'
      : descriptor.items || descriptor.cards || descriptor.entries || descriptor.products
        ? ['directory', 'marketplace_listings', 'tool'].includes(normalizeType(descriptor.type) ?? '')
          ? normalizeType(descriptor.type)
          : 'feature_grid'
        : descriptor.title || descriptor.body || descriptor.html || descriptor.text
          ? 'rich_text'
          : undefined;
  const type = normalizeType(firstValue(descriptor, ['type', 'kind', 'blockType']), inferred);
  if (!type) return null;
  const base = {
    type,
    key: type,
    eyebrow: firstText(descriptor, ['eyebrow', 'badge']) || undefined,
    title: firstText(descriptor, ['title', 'heading', 'name']) || undefined,
    body: [plainText(firstValue(descriptor, ['body', 'description', 'text'])), text(descriptor.html)].filter(Boolean).join(' ') || undefined,
    cta: (() => {
      const href = safeHref(firstValue(descriptor, ['ctaHref', 'href', 'url']));
      const label = firstText(descriptor, ['ctaLabel', 'cta']);
      return href && label ? { label, href } : undefined;
    })(),
  };
  const items = toItems(firstValue(descriptor, ['items', 'cards', 'entries', 'products', 'links']) ?? []);
  const groups = toGroups(firstValue(descriptor, ['groups', 'sections', 'topics']) ?? []);
  const media = toMedia(firstValue(descriptor, ['media', 'images']) ?? []);
  const tool = configuredRecord(ctx, ['tool', 'widget']);
  const toolSource = record(descriptor.tool ?? descriptor.widget ?? descriptor);
  const actionHref = safeHref(firstValue(toolSource, ['actionUrl', 'action', 'endpoint', 'url']) ?? firstValue(tool, ['actionUrl', 'action', 'endpoint']));
  return {
    ...base,
    items: items.length > 0 ? items : undefined,
    groups: groups.length > 0 ? groups : undefined,
    media: media.length > 0 ? media : undefined,
    action: actionHref ? {
      label: firstText(toolSource, ['cta', 'buttonLabel', 'actionLabel'], 'Run'),
      href: actionHref,
      param: slug(firstValue(toolSource, ['param', 'inputName'])) || 'q',
    } : undefined,
  };
}

function disabledTypes(ctx: BlockContext): Set<BlockType> {
  const disabled = new Set<BlockType>();
  for (const cap of ctx.site.capabilities ?? []) {
    const key = slug(cap.key);
    if (cap.enabled === false && CAPABILITY_BLOCKS[key]) disabled.add(CAPABILITY_BLOCKS[key]);
  }
  for (const source of [ctx.config, ctx.blueprint, ctx.pageConfig, ctx.content]) {
    for (const value of strings(source.disabledBlocks)) {
      const type = normalizeType(value);
      if (type) disabled.add(type);
    }
  }
  return disabled;
}

function blockPlan(ctx: BlockContext): { order: BlockType[]; descriptors: JsonRecord[] } {
  const order: BlockType[] = [];
  const descriptors: JsonRecord[] = [];
  for (const source of [ctx.content, ctx.pageConfig, ctx.config, ctx.blueprint]) {
    const raw = firstValue(source, ['blockOrder', 'blocks', 'layout', 'order']);
    const entries = Array.isArray(raw) ? raw : strings(raw);
    for (const entry of entries) {
      if (typeof entry === 'string') {
        const type = normalizeType(entry);
        if (type && !order.includes(type)) order.push(type);
      } else if (record(entry)) {
        descriptors.push(record(entry));
        const type = normalizeType(firstValue(entry, ['type', 'kind', 'blockType']));
        if (type && !order.includes(type)) order.push(type);
      }
    }
    if (order.length > 0 || descriptors.length > 0) break;
  }
  return { order, descriptors };
}

export function resolveBlocks(site: PublishedSite, page: PublishedPage): ResolvedBlock[] {
  const template = getTemplateKey(site) as TemplateKey;
  const pages = getPages(site);
  const media = toMedia(getMedia(site));
  const ctx: BlockContext = {
    site,
    page,
    template,
    pages,
    config: getSiteConfig(site),
    blueprint: getThemeBlueprint(site),
    content: record(page.content),
    pageConfig: record(record(ctxConfigPage(page, site))),
    contentItems: getContentItems(site),
    media,
  };
  const disabled = disabledTypes(ctx);
  const plan = blockPlan(ctx);
  const explicit = [...plan.descriptors, ...records(ctx.content.blocks)].map((entry) => descriptorToBlock(entry, ctx))
    .filter((block): block is ResolvedBlock => block !== null && !disabled.has(block.type));

  const resolved: ResolvedBlock[] = [];
  const used = new Set<number>();
  const order = plan.order.length > 0 ? plan.order : explicit.length > 0 ? [] : DEFAULT_ORDER[template];
  for (const type of order) {
    let matched = false;
    explicit.forEach((block, index) => {
      if (!used.has(index) && block.type === type) {
        resolved.push(block);
        used.add(index);
        matched = true;
      }
    });
    if (!matched) {
      const generated = defaultBlock(type, ctx);
      if (generated && !disabled.has(generated.type)) resolved.push(generated);
    }
  }
  if (explicit.length > 0 && plan.order.length === 0) {
    resolved.push(...explicit);
    for (const type of DEFAULT_ORDER[template]) {
      if (resolved.some((block) => block.type === type)) continue;
      const generated = defaultBlock(type, ctx);
      if (generated) resolved.push(generated);
    }
  } else {
    resolved.push(...explicit.filter((_, index) => !used.has(index)));
  }

  return resolved.filter((block) => !disabled.has(block.type)).map((block, index) => ({ ...block, key: `${block.type}-${index}` }));
}

function ctxConfigPage(page: PublishedPage, site: PublishedSite): JsonRecord {
  const config = getSiteConfig(site);
  const pages = record(config.pages);
  return record(pages[page.slug]);
}

export function getTemplateDefaults(template: TemplateKey): BlockType[] {
  return DEFAULT_ORDER[template];
}

export function getHomeBlocks(site: PublishedSite): ResolvedBlock[] {
  const home = getHomePage(site);
  return home ? resolveBlocks(site, home) : [];
}
