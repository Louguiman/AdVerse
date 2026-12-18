import type { Metadata } from 'next';
import { ConsentProvider } from '@/components/consent-provider';
import './globals.css';

export const metadata: Metadata = {
  title: 'ADVERSE Publisher',
  description: 'Published by ADVERSE',
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body><ConsentProvider>{children}</ConsentProvider></body>
    </html>
  );
}
