export const ACCESS_COOKIE = 'adverse_access_token';
export const REFRESH_COOKIE = 'adverse_refresh_token';
export const WORKSPACE_COOKIE = 'adverse_workspace_id';
export const WORKSPACE_LABEL_COOKIE = 'adverse_workspace_label';

type CookieStore = { get(name: string): { value: string } | undefined };

export type Session = {
  accessToken: string;
  refreshToken: string | null;
  workspaceId: string | null;
  workspaceLabel: string | null;
};

export function readSession(store: CookieStore): Session {
  const rawLabel = store.get(WORKSPACE_LABEL_COOKIE)?.value;
  let workspaceLabel: string | null = null;
  if (rawLabel) {
    try {
      workspaceLabel = decodeURIComponent(rawLabel);
    } catch {
      workspaceLabel = rawLabel;
    }
  }
  return {
    accessToken: store.get(ACCESS_COOKIE)?.value ?? '',
    refreshToken: store.get(REFRESH_COOKIE)?.value ?? null,
    workspaceId: store.get(WORKSPACE_COOKIE)?.value ?? null,
    workspaceLabel,
  };
}
