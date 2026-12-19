import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PUBLISHER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE_HOST = 'e2e-site.test';
const UNKNOWN_HOST = 'unknown.e2e.test';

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

function startMockApi(port) {
  const site = {
    hostname: SITE_HOST,
    assetId: '00000000-0000-4000-8000-000000000001',
    name: 'E2E Site',
    slug: 'e2e-site',
    type: 'blog',
    primaryLocale: 'en',
    siteConfig: {},
    seoConfig: { title: 'E2E Site', description: 'E2E description' },
    theme: null,
    publication: { configVersion: 3, publishedAt: new Date().toISOString() },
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
        seo: { description: 'About description' },
        content: { blocks: [{ title: 'Our Story', body: 'Founded for the test' }] },
      },
    ],
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (!url.pathname.endsWith('/public/site/resolve')) {
      res.writeHead(404);
      res.end();
      return;
    }
    const host = (url.searchParams.get('host') ?? '').toLowerCase();
    if (host !== SITE_HOST) {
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
        res.on('end', () => resolve({ status: res.statusCode, body }));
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
    assert.ok(home.body.includes('data-ad-slot="home-hero-1"'), 'home should render configured ad slot');
    assert.ok(home.body.includes('data-consent="required"'), 'ad slot must be consent-gated by default');
    assert.ok(home.body.includes('data-policy-status="eligible"'), 'ad slot should carry evaluated policy status');
    assert.ok(home.body.includes('data-reporting-unit="home-hero-1"'), 'ad slot should carry its reporting unit');
    assert.ok(home.body.includes('data-ad-loader="consent-managed"'), 'ad slot should use the consent-managed loader');
    assert.ok(home.body.includes('Enable ads'), 'user-initiated consent control should render');
    assert.ok(home.body.includes('data-affiliate-disclosure="visible"'), 'affiliate disclosure should render');
    assert.ok(home.body.includes('Advertising disclosure: this link is affiliate.'), 'affiliate link disclosure text should render');
    assert.ok(home.body.includes('data-affiliate-token="affiliate-token-e2e"'), 'affiliate link should route through public redirect');

    const about = await request(publisherPort, '/about', SITE_HOST);
    assert.equal(about.status, 200);
    assert.ok(about.body.includes('About Us'), 'slug page should render');
    assert.ok(about.body.includes('data-affiliate-disclosure="visible"'), 'slug page should render affiliate disclosure');

    const robots = await request(publisherPort, '/robots.txt', SITE_HOST);
    assert.equal(robots.status, 200);
    assert.ok(robots.body.includes(`https://${SITE_HOST}/sitemap.xml`), 'robots should reference sitemap');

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
