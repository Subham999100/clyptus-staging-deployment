// ============================================================
// Clyptus Job Portal - Candidate Portal Session Management
// The access token is held in memory only. The session is restored after a
// reload, and renewed when it expires, through the HttpOnly refresh cookie
// (see lib/portal-session.ts).
// ============================================================

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { candidateSession, useSessionStatus } from '../../../lib/portal-sessions';
import { candidateApi, clearCandidateToken, getCandidateToken, setCandidateToken } from './api';
import { candidateQueryKeys } from './queryKeys';
import {
  CandidateAuthResult,
  CandidateFullProfile,
  CandidateLoginRequest,
  CandidateMeResult,
  CandidateRegisterRequest,
  CandidateResumeMetadata,
} from './types';

export function useCandidateResume() {
  const token = getCandidateToken();

  return useQuery({
    queryKey: candidateQueryKeys.resume,
    queryFn: () => candidateApi.get<CandidateResumeMetadata>('/candidate/profile/resume'),
    enabled: !!token,
    staleTime: 60 * 1000,
    retry: (failureCount, error: any) => {
      if (error?.status === 401 || error?.status === 403) return false;
      return failureCount < 2;
    },
  });
}

export function useCandidateProfile() {
  const token = getCandidateToken();

  return useQuery({
    queryKey: candidateQueryKeys.profile,
    queryFn: () => candidateApi.get<CandidateFullProfile>('/candidate/profile'),
    enabled: !!token,
    staleTime: 60 * 1000,
    retry: (failureCount, error: any) => {
      if (error?.status === 401 || error?.status === 403) return false;
      return failureCount < 2;
    },
  });
}

export function useCandidateMe() {
  const token = getCandidateToken();

  return useQuery({
    queryKey: candidateQueryKeys.me,
    queryFn: () => candidateApi.get<CandidateMeResult>('/candidate/auth/me'),
    enabled: !!token,
    staleTime: 5 * 60 * 1000,
    retry: (failureCount, error: any) => {
      // Do not retry on 401/403 auth failures
      if (error?.status === 401 || error?.status === 403) return false;
      return failureCount < 2;
    },
  });
}

export function useCandidateAuth() {
  const queryClient = useQueryClient();
  const sessionStatus = useSessionStatus(candidateSession);
  const token = getCandidateToken();
  const { data: me, isLoading, error, refetch } = useCandidateMe();

  const login = useCallback(
    async (credentials: CandidateLoginRequest): Promise<CandidateAuthResult> => {
      const result = await candidateApi.post<CandidateAuthResult>(
        '/candidate/auth/login',
        credentials,
      );
      setCandidateToken(result.accessToken);
      // Pre-seed me query in cache
      queryClient.setQueryData(candidateQueryKeys.me, {
        id: result.user.id,
        email: result.user.email,
        firstName: result.user.firstName,
        lastName: result.user.lastName,
        role: result.user.role,
        isEmailVerified: result.user.isEmailVerified,
        createdAt: result.user.createdAt || new Date().toISOString(),
        profile: result.profile,
      } as CandidateMeResult);
      return result;
    },
    [queryClient],
  );

  const register = useCallback(
    async (payload: CandidateRegisterRequest): Promise<CandidateAuthResult> => {
      const result = await candidateApi.post<CandidateAuthResult>(
        '/candidate/auth/register',
        payload,
      );
      setCandidateToken(result.accessToken);
      queryClient.setQueryData(candidateQueryKeys.me, {
        id: result.user.id,
        email: result.user.email,
        firstName: result.user.firstName,
        lastName: result.user.lastName,
        role: result.user.role,
        isEmailVerified: result.user.isEmailVerified,
        createdAt: result.user.createdAt || new Date().toISOString(),
        profile: result.profile,
      } as CandidateMeResult);
      return result;
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    try {
      await candidateSession.signOut(() => candidateApi.post('/candidate/auth/logout'));
    } finally {
      queryClient.removeQueries({ queryKey: candidateQueryKeys.me });
      queryClient.removeQueries({ queryKey: candidateQueryKeys.applications.all });
      queryClient.removeQueries({ queryKey: candidateQueryKeys.profile });
      queryClient.removeQueries({ queryKey: candidateQueryKeys.resume });
      window.location.assign('/login');
    }
  }, [queryClient]);

  // Listen for session expired events
  useEffect(() => {
    const handleExpired = () => {
      clearCandidateToken();
      queryClient.removeQueries({ queryKey: candidateQueryKeys.me });
    };
    window.addEventListener('clyptus:candidate-session-expired', handleExpired);
    return () => {
      window.removeEventListener('clyptus:candidate-session-expired', handleExpired);
    };
  }, [queryClient]);

  const isAuthenticated = Boolean(token && me && !error);
  // The server (or network) could not be reached: the session may still be valid.
  const status = (error as { status?: number } | null)?.status;
  const isUnavailable =
    sessionStatus === 'unavailable' || (!!error && !me && (status === undefined || status >= 500));

  return {
    sessionStatus,
    isUnavailable,
    retrySession: async () => {
      if (candidateSession.status === 'unavailable') await candidateSession.retryBootstrap();
      await refetch();
    },
    user: me,
    profile: me?.profile ?? null,
    isAuthenticated,
    isLoading: sessionStatus === 'initializing' || (!!token && isLoading),
    login,
    register,
    logout,
    refetchMe: refetch,
  };
}
