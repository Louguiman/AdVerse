export type SearchParams = Record<string, string | string[] | undefined>;

export function oneParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}
