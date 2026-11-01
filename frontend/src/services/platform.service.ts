// ============================================================
// Clyptus Job Portal - Platform Super Admin Service
// Connects UI with /api/v1/platform/* backend endpoints
// Production requests return real API data or explicit errors.
// ============================================================

import { apiClient } from './api';
import {
  PlatformDashboardSummary,
  Organisation,
  PlatformAdminUser,
  TokenPlan,
  TokenTransaction,
  AuditLogItem,
  SecurityEvent,
  PlatformSetting,
  SupportTicket,
  SupportMessage,
  SupportTicketsResponse,
  ReportsOverview,
  PlatformMonitoringOverview,
} from '../types/platform.types';
export const PlatformService = {
  async read(path: string, params?: Record<string, unknown>): Promise<any> {
    const response: any = await apiClient.get(`/platform/${path}`, { params });
    return response.meta ? response : (response.data ?? response);
  },
  async write(path: string, body: unknown = {}, method: 'post' | 'patch' = 'post'): Promise<any> {
    const response: any = await apiClient[method](`/platform/${path}`, body);
    return response.data ?? response;
  },
  // ------------------------------------------------------------
  // DASHBOARD
  // ------------------------------------------------------------
  async getDashboardSummary(): Promise<PlatformDashboardSummary> {
    try {
      const res: any = await apiClient.get('/platform/dashboard');
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  // ------------------------------------------------------------
  // ORGANISATIONS
  // ------------------------------------------------------------
  async getOrganisations(params?: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
    tier?: string;
  }): Promise<{ data: Organisation[]; meta: { total: number; totalPages: number; page: number } }> {
    try {
      const res: any = await apiClient.get('/platform/organisations', { params });
      return res.data ? res : { data: res, meta: { total: res.length, totalPages: 1, page: 1 } };
    } catch (failure) {
      throw failure;
    }
  },

  async getOrganisationById(id: string): Promise<Organisation> {
    try {
      const res: any = await apiClient.get(`/platform/organisations/${id}`);
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async createOrganisation(payload: any): Promise<Organisation> {
    try {
      const res: any = await apiClient.post('/platform/organisations', payload);
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async suspendOrganisation(id: string, reason: string): Promise<Organisation> {
    try {
      const res: any = await apiClient.post(`/platform/organisations/${id}/suspend`, { reason });
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async activateOrganisation(id: string): Promise<Organisation> {
    try {
      const res: any = await apiClient.post(`/platform/organisations/${id}/activate`);
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async transferSuperAdmin(
    orgId: string,
    payload: { newEmail: string; newPassword: string; confirmPassword: string },
  ) {
    try {
      const res: any = await apiClient.post(
        `/platform/organisations/${orgId}/super-admin/transfer`,
        payload,
      );
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  // ------------------------------------------------------------
  // PLATFORM ADMINS
  // ------------------------------------------------------------
  async getAdmins(): Promise<{ data: PlatformAdminUser[] }> {
    try {
      const res: any = await apiClient.get('/platform/admins');
      return res.data ? res : { data: res };
    } catch (failure) {
      throw failure;
    }
  },

  async createAdmin(payload: any): Promise<PlatformAdminUser> {
    try {
      const res: any = await apiClient.post('/platform/admins', payload);
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async toggleAdminStatus(id: string, isActive: boolean): Promise<PlatformAdminUser> {
    try {
      const res: any = await apiClient.patch(`/platform/admins/${id}/status`, { isActive });
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async resetAdminPassword(id: string, password: string): Promise<any> {
    try {
      const res: any = await apiClient.post(`/platform/admins/${id}/reset-password`, { password });
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  // ------------------------------------------------------------
  // TOKEN PLANS & LEDGER
  // ------------------------------------------------------------
  async getTokenPlans(): Promise<TokenPlan[]> {
    try {
      const res: any = await apiClient.get('/platform/token-plans');
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async createTokenPlan(payload: any): Promise<TokenPlan> {
    try {
      const res: any = await apiClient.post('/platform/token-plans', payload);
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async getTokenTransactions(params?: any): Promise<{ data: TokenTransaction[]; meta: any }> {
    try {
      const res: any = await apiClient.get('/platform/token-transactions', { params });
      return res.data ? res : { data: res, meta: { total: res.length } };
    } catch (failure) {
      throw failure;
    }
  },

  async adjustTokens(payload: {
    organisationId: string;
    type: string;
    amount: number;
    reason: string;
    referenceId?: string;
  }) {
    try {
      const res: any = await apiClient.post('/platform/tokens/adjust', payload);
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  // ------------------------------------------------------------
  // ANALYTICS, AUDIT & SECURITY
  // ------------------------------------------------------------
  async getAnalytics(timeframe = '30d') {
    try {
      const res: any = await apiClient.get('/platform/analytics', { params: { timeframe } });
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async getAuditLogs(params?: any): Promise<{ data: AuditLogItem[]; meta: any }> {
    try {
      const res: any = await apiClient.get('/platform/audit-logs', { params });
      return res.data ? res : { data: res, meta: { total: res.length } };
    } catch (failure) {
      throw failure;
    }
  },

  async getSecurityEvents(params?: any): Promise<{ data: SecurityEvent[]; meta: any }> {
    try {
      const res: any = await apiClient.get('/platform/security/events', { params });
      return res.data ? res : { data: res, meta: { total: res.length } };
    } catch (failure) {
      throw failure;
    }
  },

  async resolveSecurityEvent(id: string, resolutionNotes: string) {
    try {
      const res: any = await apiClient.post(`/platform/security/events/${id}/resolve`, {
        resolutionNotes,
      });
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async getSettings(): Promise<PlatformSetting[]> {
    try {
      const res: any = await apiClient.get('/platform/settings');
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async updateSetting(key: string, value: any): Promise<PlatformSetting> {
    try {
      const res: any = await apiClient.patch(`/platform/settings/${key}`, { value });
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async getMonitoringOverview(): Promise<PlatformMonitoringOverview> {
    try {
      const res: any = await apiClient.get('/platform/monitoring');
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  // ------------------------------------------------------------
  // SUPPORT OPERATIONS
  // ------------------------------------------------------------
  async getSupportTickets(params?: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
    priority?: string;
    category?: string;
    organisationId?: string;
    assignedToUserId?: string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
  }): Promise<SupportTicketsResponse> {
    try {
      const res: any = await apiClient.get('/platform/support', { params });
      return res.meta ? res : (res.data || res);
    } catch (failure) {
      throw failure;
    }
  },

  async getSupportTicketById(id: string): Promise<SupportTicket> {
    try {
      const res: any = await apiClient.get(`/platform/support/${id}`);
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async createSupportTicket(data: {
    subject: string;
    description: string;
    organisationId?: string;
    priority?: string;
    category?: string;
    assignedToUserId?: string;
  }): Promise<SupportTicket> {
    try {
      const res: any = await apiClient.post('/platform/support', data);
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async addSupportMessage(
    ticketId: string,
    data: { body: string; isInternal?: boolean },
  ): Promise<SupportMessage> {
    try {
      const res: any = await apiClient.post(`/platform/support/${ticketId}/messages`, data);
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async updateSupportTicket(
    ticketId: string,
    data: { subject?: string; description?: string; priority?: string; category?: string },
  ): Promise<SupportTicket> {
    try {
      const res: any = await apiClient.patch(`/platform/support/${ticketId}`, data);
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async updateSupportTicketStatus(
    ticketId: string,
    data: { status: string; resolutionNotes?: string },
  ): Promise<SupportTicket> {
    try {
      const res: any = await apiClient.patch(`/platform/support/${ticketId}/status`, data);
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async assignSupportTicket(
    ticketId: string,
    data: { assignedToUserId: string | null },
  ): Promise<SupportTicket> {
    try {
      const res: any = await apiClient.patch(`/platform/support/${ticketId}/assignment`, data);
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  // ------------------------------------------------------------
  // REPORTS & ANALYTICS
  // ------------------------------------------------------------
  async getReportsOverview(params?: {
    timeframe?: string;
    startDate?: string;
    endDate?: string;
    organisationId?: string;
  }): Promise<ReportsOverview> {
    try {
      const res: any = await apiClient.get('/platform/reports/overview', { params });
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async exportReportsCsv(params?: {
    timeframe?: string;
    startDate?: string;
    endDate?: string;
    organisationId?: string;
    type?: 'overview' | 'organisations' | 'jobs' | 'applications';
  }): Promise<void> {
    try {
      const urlParams: Record<string, string> = {};
      if (params?.timeframe) urlParams.timeframe = params.timeframe;
      if (params?.startDate) urlParams.startDate = params.startDate;
      if (params?.endDate) urlParams.endDate = params.endDate;
      if (params?.organisationId) urlParams.organisationId = params.organisationId;
      if (params?.type) urlParams.type = params.type;

      // Through apiClient so an expired access token is refreshed and the download retried once.
      const response = await apiClient.get('/platform/reports/export', {
        params: urlParams,
        responseType: 'blob',
        timeout: 60000,
      });
      const blob = response.data as Blob;
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `clyptus-${params?.type || 'report'}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(downloadUrl);
    } catch (failure) {
      throw failure;
    }
  },

  // ------------------------------------------------------------
  // NOTIFICATIONS
  // ------------------------------------------------------------
  async getNotifications(params?: {
    page?: number;
    limit?: number;
    unread?: string;
    type?: string;
    severity?: string;
    search?: string;
  }): Promise<any> {
    try {
      const res: any = await apiClient.get('/platform/notifications', { params });
      return res.data ? res : { data: res, meta: { total: res.length, totalPages: 1, page: 1 }, unread: 0 };
    } catch (failure) {
      throw failure;
    }
  },

  async getUnreadNotificationCount(): Promise<{ unread: number }> {
    try {
      const res: any = await apiClient.get('/platform/notifications/unread-count');
      return res.data || res;
    } catch (failure) {
      return { unread: 0 };
    }
  },

  async markNotificationRead(id: string): Promise<any> {
    try {
      const res: any = await apiClient.patch(`/platform/notifications/${id}/read`);
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async markAllNotificationsRead(): Promise<any> {
    try {
      const res: any = await apiClient.post('/platform/notifications/mark-all-read');
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },

  async deleteNotification(id: string): Promise<any> {
    try {
      const res: any = await apiClient.delete(`/platform/notifications/${id}`);
      return res.data || res;
    } catch (failure) {
      throw failure;
    }
  },
};

