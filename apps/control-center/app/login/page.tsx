import { Notice } from '@/components/notice';

type SearchParams = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

const ERRORS: Record<string, string> = {
  credentials: 'Invalid credentials.',
  memberships: 'Unable to load workspace memberships.',
  workspace: 'No active workspace is available for this user.',
  tokens: 'Authentication tokens were not returned.',
  session: 'Session expired.',
};

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const error = one(searchParams.error);
  return (
    <div className="login-wrap">
      <div className="login-card">
        <h1>Sign in</h1>
        {error ? <Notice searchParams={{ error: ERRORS[error] ?? error }} /> : null}
        <form action="/api/auth/login" method="POST">
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" autoComplete="username" required />
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required />
          <button type="submit">Sign in</button>
        </form>
      </div>
    </div>
  );
}
