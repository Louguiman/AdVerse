import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import './globals.css';
import { AutoRefresh } from '@/components/auto-refresh';
import { Nav } from '@/components/nav';
import { readSession } from '@/lib/session';

export const metadata: Metadata = {
  title: 'ADVERSE Control Center',
  description: 'Internal Agent Ops console',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const session = readSession(cookies());
  return (
    <html lang="en">
      <body>
        <AutoRefresh />
        <div className="shell">
          <Nav workspaceLabel={session.workspaceLabel} />
          <main className="main">{children}</main>
        </div>
      </body>
    </html>
  );
}
