import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getPages, resolveSite } from '@/lib/site';

export const revalidate = 60;

export default async function SitePage({ params }: { params: { slug: string } }) {
  const host = headers().get('x-forwarded-host') ?? headers().get('host') ?? '';
  const site = await resolveSite(host);
  if (!site) notFound();
  const pages = getPages(site);
  const page = pages.find((p) => p.slug === params.slug);
  if (!page) notFound();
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
        {blocks.length > 0 ? blocks.map((b, i) => (
          <section key={i}>
            {b.title ? <h2>{String(b.title)}</h2> : null}
            {b.body ? <p>{String(b.body)}</p> : null}
            {b.html ? <div dangerouslySetInnerHTML={{ __html: String(b.html) }} /> : null}
          </section>
        )) : <p>{String((page.content as any)?.body ?? (page.seo as any)?.description ?? 'No content yet.')}</p>}
      </article>
      <footer className="footer">Powered by ADVERSE · v{site.publication?.configVersion ?? 1}</footer>
    </main>
  );
}
