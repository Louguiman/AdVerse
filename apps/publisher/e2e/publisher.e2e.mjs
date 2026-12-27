import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PUBLISHER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE_HOST = 'e2e-site.test';
const NOINDEX_HOST = 'noindex.e2e.test';
const UNKNOWN_HOST = 'unknown.e2e.test';
const PUBLISHED_AT = '2026-01-15T12:00:00.000Z';

const TEMPLATE_CASES = [
  { host: 'blog.e2e.test', key: 'blog', block: 'article_list' },
  { host: 'magazine.e2e.test', key: 'magazine', block: 'feature_grid' },
  { host: 'directory.e2e.test', key: 'directory', block: 'directory', expect: 'SaaS Directory' },
  { host: 'tool.e2e.test', key: 'tool', block: 'tool_panel', expect: 'data-tool-form="true"' },
  { host: 'portal.e2e.test', key: 'portal', block: 'portal_links', expect: 'Resources' },
  { host: 'marketplace.e2e.test', key: 'marketplace', block: 'marketplace_listings', expect: '$19.00' },
  { host: 'knowledge.e2e.test', key: 'knowledge-base', block: 'knowledge_tree', expect: 'Getting Started' },
];

let serverLogs = '';

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

function makeSite(host, templateKey, overrides = {}) {
  const title = `${templateKey} E2E Site`;
  const site = {
    hostname: host,
    assetId: '00000000-0000-4000-8000-000000000001',
    name: title,
    slug: templateKey,
    type: templateKey,
    primaryLocale: 'en-US',
    siteConfig: {},
    seoConfig: { title, description: 'E2E description' },
    seoRecords: [{ version: 1, title, description: 'E2E description', canonicalUrl: `https://${host}/`, robots: 'index,follow', structuredData: { '@type': 'Organization', name: title, url: `https://${host}` } }],
    template: { key: templateKey, name: title, capabilities: ['seo', 'media'], blockSchemas: {} },
    capabilities: [{ key: 'seo', enabled: true, config: {} }, { key: 'media', enabled: true, config: {} }],
    theme: { key: `${templateKey}-theme`, name: 'E2E Theme', tokens: { brand: '#123456', accent: '#abcdef' }, blueprint: {} },
    publication: { configVersion: 3, publishedAt: PUBLISHED_AT, snapshot: { config: { version: 3, config: {} } } },
    monetization: {
      placements: [{ key: 'home-hero', provider: 'adsense', slot: 'home-hero-1', format: 'banner', position: 'hero', enabled: true, requiresConsent: true, policyStatus: 'eligible', reportingUnit: 'home-hero-1' }],
      affiliate: { defaultDisclosure: 'Advertising disclosure: some links on this site are affiliate links.', links: [{ token: 'affiliate-token-e2e', disclosureText: 'Advertising disclosure: this link is affiliate.', requiresDisclosure: true, rel: 'nofollow sponsored' }] },
    },
    pages: [
      {
        slug: 'home',
        title: 'Home',
        pageType: 'home',
        sortOrder: 0,
        content: { blocks: [{ type: 'hero', title: 'E2E Hero', body: 'Rendered from snapshot' }] },
      },
      {
        slug: 'about',
        title: 'About Us',
        pageType: 'page',
        sortOrder: 1,
        seo: { description: 'About description', robots: 'noindex' },
        content: { blocks: [{ title: 'Our Story', body: 'Founded for the test', html: "<script>alert('xss')</script><b>unsafe</b>" }] },
      },
      {
        slug: 'guide',
        title: 'Guide',
        pageType: 'article',
        sortOrder: 2,
        seoRecords: [{ version: 2, title: 'Guide Title', description: 'Guide description', canonicalUrl: `https://${host}/custom-guide`, structuredData: { '@type': 'HowTo', name: 'Guide' } }],
        content: { blocks: [{ type: 'rich_text', title: 'Steps', body: 'Follow these steps.' }] },
      },
    ],
  };
  return { ...site, ...overrides };
}

function templateContent(key) {
  switch (key) {
    case 'magazine':
      return { blockOrder: ['hero', 'feature_grid', 'article_list'], features: [{ name: 'Cover Story', description: 'Lead feature', url: '/guide', category: 'Feature' }] };
    case 'directory':
      return { blockOrder: ['hero', 'directory'], categories: ['SaaS'], items: [{ name: 'SaaS Directory', description: 'Curated listings', url: 'https://example.org/dir', category: 'SaaS' }] };
    case 'tool':
      return { blockOrder: ['hero', 'tool_panel'], tool: { name: 'Domain Finder', description: 'Check availability', actionUrl: 'https://example.org/search', param: 'domain', cta: 'Check' } };
    case 'portal':
      return { blockOrder: ['hero', 'portal_links'], groups: [{ title: 'Resources', items: [{ name: 'Docs', description: 'Documentation', url: '/guide' }] }] };
    case 'marketplace':
      return { blockOrder: ['hero', 'marketplace_listings'], products: [{ name: 'Starter Pack', description: 'Entry tier', price: '$19.00', url: 'https://example.org/buy' }] };
    case 'knowledge-base':
      return { blockOrder: ['hero', 'knowledge_tree'], sections: [{ title: 'Getting Started', items: [{ name: 'Install', description: 'Setup guide', url: '/guide' }] }] };
    default:
      return {};
  }
}

function startMockApi(port) {
  const sites = new Map();
  sites.set(SITE_HOST, makeSite(SITE_HOST, 'blog'));
  sites.set(NOINDEX_HOST, makeSite(NOINDEX_HOST, 'blog', {
    seoConfig: { title: 'Hidden Site', description: 'Hidden', robots: 'noindex,nofollow' },
    seoRecords: [{ version: 1, robots: 'noindex,nofollow' }],
  }));
  for (const item of TEMPLATE_CASES) {
    const site = makeSite(item.host, item.key);
    site.pages[0].content = templateContent(item.key);
    sites.set(item.host, site);
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (!url.pathname.endsWith('/public/site/resolve')) {
      res.writeHead(404);
      res.end();
      return;
    }
    const host = (url.searchParams.get('host') ?? '').toLowerCase();
    const site = sites.get(host);
    if (!site) {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end('{}');
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(site));
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

function request(port, reqPath, host) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: reqPath, method: 'GET', headers: { host, accept: 'text/html' } },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => resolve({ status: res.statusCode, body, headers: res.headers }));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

async function waitForReady(port, host, timeoutMs = 60000) {
  const startedAt = Date.now();
  let lastError = null;
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const res = await request(port, '/', host);
      if (res.status === 200) return;
      lastError = new Error(`status ${res.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`publisher did not become ready: ${lastError?.message ?? 'timeout'}`);
}

async function main() {
  const mockPort = await getFreePort();
  const publisherPort = await getFreePort();
  const mockApi = await startMockApi(mockPort);
  const child = spawn('pnpm', ['exec', 'next', 'start', '-p', String(publisherPort)], {
    cwd: PUBLISHER_DIR,
    env: { ...process.env, ADVERSE_API_BASE_URL: `http://127.0.0.1:${mockPort}/api/v1`, PORT: String(publisherPort) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => {
    serverLogs += chunk.toString();
  });
  child.stderr.on('data', (chunk) => {
    serverLogs += chunk.toString();
  });

  try {
    await waitForReady(publisherPort, SITE_HOST);

    const home = await request(publisherPort, '/', SITE_HOST);
    assert.equal(home.status, 200);
    assert.ok(home.body.includes('E2E Site'), 'home should render the site name');
    assert.ok(home.body.includes('E2E Hero'), 'home should render the hero block');
    assert.ok(home.body.includes('data-template="blog"'), 'home should render the configured template');
    assert.ok(home.body.includes('--theme-brand:#123456'), 'home should apply theme tokens');
    assert.ok(home.body.includes('lang="en-US"'), 'home should apply primary locale');
    assert.ok(home.body.includes('<link rel="canonical" href="https://e2e-site.test/"'), 'home should render canonical URL');
    assert.ok(home.body.includes('application/ld+json'), 'home should emit JSON-LD');
    assert.ok(home.body.includes('"@type":"WebSite"'), 'home should emit WebSite schema');
    assert.ok(home.body.includes('"@type":"Organization"'), 'home should emit configured structured data');
    assert.ok(home.body.includes('data-ad-slot="home-hero-1"'), 'home should render configured ad slot');
    assert.ok(home.body.includes('data-consent="required"'), 'ad slot must be consent-gated by default');
    assert.ok(home.body.includes('data-policy-status="eligible"'), 'ad slot should carry evaluated policy status');
    assert.ok(home.body.includes('data-reporting-unit="home-hero-1"'), 'ad slot should carry its reporting unit');
    assert.ok(home.body.includes('data-ad-loader="consent-managed"'), 'ad slot should use the consent-managed loader');
    assert.ok(home.body.includes('Enable ads'), 'user-initiated consent control should render');
    assert.ok(home.body.includes('data-affiliate-disclosure="visible"'), 'affiliate disclosure should render');
    assert.ok(home.body.includes('Advertising disclosure: this link is affiliate.'), 'affiliate link disclosure text should render');
    assert.ok(home.body.includes('data-affiliate-token="affiliate-token-e2e"'), 'affiliate link should route through public redirect');
    assert.equal(home.headers['x-content-type-options'], 'nosniff');
    assert.equal(home.headers['referrer-policy'], 'strict-origin-when-cross-origin');
    const cssPath = home.body.match(/\/_next\/static\/css\/[^"']+\.css/)?.[0];
    assert.ok(cssPath, 'home should reference static CSS');
    const css = await request(publisherPort, cssPath, SITE_HOST);
    assert.equal(css.status, 200);
    assert.ok(String(css.headers['cache-control'] ?? '').includes('immutable'), 'static assets should be immutable-cached for CWV');

    const about = await request(publisherPort, '/about', SITE_HOST);
    assert.equal(about.status, 200);
    assert.ok(about.body.includes('About Us'), 'slug page should render');
    assert.ok(about.body.includes('data-affiliate-disclosure="visible"'), 'slug page should render affiliate disclosure');
    assert.ok(about.body.includes('noindex'), 'slug page should honor noindex robots');
    assert.ok(!about.body.includes("<script>alert('xss')</script>"), 'untrusted HTML must never render as a script');
    assert.ok(about.body.includes('&lt;script&gt;'), 'untrusted HTML should be escaped as text');

    const guide = await request(publisherPort, '/guide', SITE_HOST);
    assert.equal(guide.status, 200);
    assert.ok(guide.body.includes('<link rel="canonical" href="https://e2e-site.test/custom-guide"'), 'page seoRecords should override canonical');
    assert.ok(guide.body.includes('"@type":"HowTo"'), 'page seoRecords should contribute structured data');

    const robots = await request(publisherPort, '/robots.txt', SITE_HOST);
    assert.equal(robots.status, 200);
    assert.ok(robots.body.includes(`https://${SITE_HOST}/sitemap.xml`), 'robots should reference sitemap');
    assert.ok(robots.body.includes('Disallow: /about'), 'robots should disallow noindex pages');

    const sitemap = await request(publisherPort, '/sitemap.xml', SITE_HOST);
    assert.equal(sitemap.status, 200);
    assert.ok(sitemap.body.includes(`https://${SITE_HOST}/`), 'sitemap should include home');
    assert.ok(sitemap.body.includes(`https://${SITE_HOST}/custom-guide`), 'sitemap should use canonical URLs');
    assert.ok(sitemap.body.includes(PUBLISHED_AT), 'sitemap should include lastModified');
    assert.ok(!sitemap.body.includes(`https://${SITE_HOST}/about`), 'sitemap should exclude noindex pages');

    for (const item of TEMPLATE_CASES) {
      const res = await request(publisherPort, '/', item.host);
      assert.equal(res.status, 200, `${item.host} should resolve`);
      assert.ok(res.body.includes(`data-template="${item.key}"`), `${item.host} should render template ${item.key}`);
      assert.ok(res.body.includes('data-block="hero"'), `${item.host} should render hero block`);
      assert.ok(res.body.includes(`data-block="${item.block}"`), `${item.host} should render ${item.block} block`);
      assert.ok(res.body.includes(`<link rel="canonical" href="https://${item.host}/"`), `${item.host} should render canonical`);
      assert.ok(res.body.includes('"@context":"https://schema.org"'), `${item.host} should emit schema.org JSON-LD`);
      if (item.expect) assert.ok(res.body.includes(item.expect), `${item.host} should render ${item.expect}`);
    }

    const noindexHome = await request(publisherPort, '/', NOINDEX_HOST);
    assert.equal(noindexHome.status, 200);
    assert.ok(noindexHome.body.includes('noindex'), 'site-level noindex should render in metadata');
    const noindexRobots = await request(publisherPort, '/robots.txt', NOINDEX_HOST);
    assert.ok(noindexRobots.body.includes('Disallow: /'), 'site-level noindex should disallow crawling');
    const noindexSitemap = await request(publisherPort, '/sitemap.xml', NOINDEX_HOST);
    assert.equal(noindexSitemap.status, 200);
    assert.ok(!noindexSitemap.body.includes(`https://${NOINDEX_HOST}/`), 'site-level noindex should be excluded from sitemap');

    const unknown = await request(publisherPort, '/', UNKNOWN_HOST);
    assert.equal(unknown.status, 404);
    assert.ok(unknown.body.includes('Site not found'), 'unknown host should render not-found');

    console.log('publisher e2e: OK');
  } finally {
    await new Promise((resolve) => {
      child.once('exit', resolve);
      child.kill('SIGTERM');
      setTimeout(resolve, 5000);
    });
    mockApi.close();
  }
}

main().catch((error) => {
  console.error(error);
  if (serverLogs) console.error(serverLogs);
  process.exit(1);
});
