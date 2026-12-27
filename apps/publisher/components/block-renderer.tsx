import Link from 'next/link';
import type { ResolvedBlock, BlockItem } from '@/lib/blocks';

function BlockLink({ href, children }: { href: string; children: React.ReactNode }) {
  if (href.startsWith('/')) return <Link href={href}>{children}</Link>;
  return <a href={href} rel="noopener noreferrer" target="_blank">{children}</a>;
}

function ItemCard({ item }: { item: BlockItem }) {
  return (
    <article className="card">
      {item.meta ? <div className="meta">{item.meta}</div> : null}
      <h3>{item.href ? <BlockLink href={item.href}>{item.title}</BlockLink> : item.title}</h3>
      {item.body ? <p>{item.body}</p> : null}
      {item.price ? <p className="price">{item.price}</p> : null}
    </article>
  );
}

export function BlockRenderer({ blocks }: { blocks: ResolvedBlock[] }) {
  return (
    <div className="blocks">
      {blocks.map((block) => (
        <section key={block.key} className={`block block-${block.type}`} data-block={block.type}>
          {block.eyebrow ? <div className="badge">{block.eyebrow}</div> : null}
          {block.title ? (block.type === 'hero' ? <h1>{block.title}</h1> : <h2>{block.title}</h2>) : null}
          {block.body ? <p className={block.type === 'hero' ? 'lead' : 'body-text'}>{block.body}</p> : null}
          {block.cta ? <p className="cta"><BlockLink href={block.cta.href}>{block.cta.label}</BlockLink></p> : null}
          {block.items ? <div className="grid">{block.items.map((item, index) => <ItemCard key={`${item.title}-${index}`} item={item} />)}</div> : null}
          {block.groups ? (
            <div className="groups">
              {block.groups.map((group, groupIndex) => (
                <div key={`${group.title}-${groupIndex}`} className="group">
                  <h3>{group.title}</h3>
                  <ul className="link-list">
                    {group.items.map((item, itemIndex) => (
                      <li key={`${item.title}-${itemIndex}`}>
                        {item.href ? <BlockLink href={item.href}>{item.title}</BlockLink> : item.title}
                        {item.body ? <span className="link-desc"> — {item.body}</span> : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : null}
          {block.action ? (
            <form className="tool-form" method="get" action={block.action.href} data-tool-form="true">
              <label htmlFor={block.key}>Tool query</label>
              <div className="tool-row">
                <input id={block.key} type="search" name={block.action.param} placeholder="Enter a query" />
                <button type="submit">{block.action.label}</button>
              </div>
            </form>
          ) : null}
          {block.media ? (
            <div className="gallery">
              {block.media.map((item, index) => (
                <figure key={`${item.src}-${index}`}>
                  <img src={item.src} alt={item.alt} width={item.width} height={item.height} loading="lazy" decoding="async" />
                  <figcaption>{item.alt}</figcaption>
                </figure>
              ))}
            </div>
          ) : null}
        </section>
      ))}
    </div>
  );
}
