// ============================================================
// Organisation portal — session & permissions.
// Permissions come from /org/auth/me (resolved server-side). They are
// only used to hide or disable UI; the API enforces every rule.
// ============================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { api, Me, Wallet } from './api';
import { qk, STALE } from './queryKeys';
import { orgSession, useSessionStatus } from '../../../lib/portal-sessions';

// The access token is in memory only; the session is restored and renewed through the HttpOnly refresh cookie.
export const getToken = () => orgSession.getToken();
export const setToken = (token: string) => orgSession.setSession(token);
export const clearToken = () => orgSession.clear();

/** Re-renders when the org session is restored, signed in, signed out or becomes unreachable. */
export const useOrgSessionStatus = () => useSessionStatus(orgSession);

export function useMe() {
  useOrgSessionStatus();
  return useQuery({
    queryKey: qk.me,
    queryFn: () => api.get<Me>('/org/auth/me'),
    staleTime: STALE.list,
    retry: false,
    enabled: !!getToken(),
  });
}

export function usePermissions() {
  const { data: me } = useMe();
  const set = useMemo(() => new Set(me?.permissions ?? []), [me?.permissions]);
  const can = useCallback((...keys: string[]) => keys.some((k) => set.has(k)), [set]);
  return { me, can, role: me?.user.role };
}

export function useWallet() {
  const { can } = usePermissions();
  return useQuery({
    queryKey: qk.tokens.wallet,
    queryFn: () => api.get<Wallet>('/org/tokens/wallet'),
    staleTime: STALE.list,
    enabled: can('tokens.read'),
  });
}

export async function login(email: string, password: string) {
  const res = await api.post<{ accessToken: string; requiresPasswordChange?: boolean }>('/org/auth/login', { email, password });
  setToken(res.accessToken);
  return res;
}

export function useLogout() {
  const qc = useQueryClient();
  return useCallback(async () => {
    // Revokes the server session (refreshing first if the access token expired), then forgets it locally.
    await orgSession.signOut(() => api.post('/org/auth/logout'));
    qc.clear();
    window.location.assign('/org/login');
  }, [qc]);
}

export const ROLE_LABEL: Record<string, string> = {
  ORGANISATION_SUPER_ADMIN: 'Org Super Admin',
  ORGANISATION_ADMIN: 'Org Admin',
  RECRUITER: 'Recruiter',
};
