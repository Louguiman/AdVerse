type SearchParams = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function Notice({ searchParams }: { searchParams?: SearchParams }) {
  const error = one(searchParams?.error);
  const ok = one(searchParams?.ok);
  if (!error && !ok) return null;
  if (error) return <div className="notice error">Error: {error}</div>;
  return <div className="notice ok">Action completed.</div>;
}
