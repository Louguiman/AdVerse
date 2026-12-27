import { headers } from 'next/headers';
import type { Metadata } from 'next';
import { ConsentProvider } from '@/components/consent-provider';
import { getThemeTokens, normalizeHost, resolveSite } from '@/lib/site';
import './globals.css';

export const metadata: Metadata = {
  title: 'ADVERSE Publisher',
  description: 'Published by ADVERSE',
  robots: { index: true, follow: true },
};

function normalizeLocale(raw?: string | null): string {
  return raw && /^[a-z]{2}(-[A-Za-z0-9]{2,8})*$/.test(raw) ? raw : 'en';
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const host = normalizeHost(headers().get('x-forwarded-host') ?? headers().get('host'));
  const site = await resolveSite(host);
  const tokens = site ? getThemeTokens(site) : {};
  return (
    <html lang={normalizeLocale(site?.primaryLocale)} style={tokens as React.CSSProperties}>
      <body><ConsentProvider>{children}</ConsentProvider></body>
    </html>
  );
}
