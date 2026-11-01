// ============================================================
// Clyptus Job Portal - Shared Platform API Client
// ============================================================

import axios, { AxiosInstance } from 'axios';
import { orgSession, platformSession } from '../lib/portal-sessions';
import { installSessionRefresh } from '../lib/portal-session';

export const apiClient: AxiosInstance = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api/v1',
  withCredentials: true,
  headers: {
    'X-Requested-With': 'XMLHttpRequest',
    'Content-Type': 'application/json',
  },
  timeout: 10000,
});

// Org requests use the org session, everything else the platform session. Each refreshes on its own.
const isOrgRequest = (config: { url?: string }) => {
  const url = config.url || '';
  return url.startsWith('/org') || url.startsWith('org');
};

installSessionRefresh(
  apiClient,
  (config) => (isOrgRequest(config) ? orgSession : platformSession),
  (session) =>
    window.dispatchEvent(
      new CustomEvent(session.portal === 'org' ? 'clyptus:org-session-expired' : 'clyptus:platform-session-expired'),
    ),
);

apiClient.interceptors.response.use(
  (response) => response.config.responseType === 'blob' ? response : response.data,
  (error) => {
    const status = error.response?.status;
    const serverError = error.response?.data?.error;
    const errorPayload = {
      ...(serverError || {
        code: status ? `HTTP_${status}` : 'NETWORK_ERROR',
        message: error.message || 'Failed to connect to platform API server',
      }),
      status,
    };

    return Promise.reject(errorPayload);
  },
);
