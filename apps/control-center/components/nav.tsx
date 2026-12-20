import Link from 'next/link';

const LINKS = [
  { href: '/', label: 'Overview' },
  { href: '/agents', label: 'Agents' },
  { href: '/runs', label: 'Runs' },
  { href: '/workflows', label: 'Workflows' },
  { href: '/approvals', label: 'Approvals' },
  { href: '/cost', label: 'Cost' },
  { href: '/memory', label: 'Memory' },
  { href: '/evaluations', label: 'Evals' },
  { href: '/workspaces', label: 'Workspaces' },
  { href: '/tenant-admin', label: 'Tenant Admin' },
];

export function Nav({ workspaceLabel }: { workspaceLabel: string | null }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <Link href="/">ADVERSE</Link>
        <span>Control Center</span>
      </div>
      <div className="workspace">{workspaceLabel ?? 'No workspace selected'}</div>
      <nav className="nav">
        {LINKS.map((link) => <Link key={link.href} href={link.href}>{link.label}</Link>)}
      </nav>
      <form action="/api/auth/logout" method="POST">
        <button className="logout" type="submit">Sign out</button>
      </form>
    </aside>
  );
}
