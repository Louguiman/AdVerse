import { serializeJsonLd } from '@/lib/seo';

export function JsonLd({ data }: { data: unknown[] }) {
  if (data.length === 0) return null;
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
