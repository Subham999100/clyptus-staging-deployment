// ============================================================
// Clyptus Job Portal - Shared Platform Authentication Store
// Used by Platform Super Admin and Platform Admin.
// ============================================================

import { create } from "zustand";
import {
  AuthService,
  AuthUser,
  PlatformLoginRole,
} from "../services/auth.service";
import {
  clearPlatformAccessToken,
  setPlatformAccessToken,
} from "../services/auth-session";
import { platformSession } from "../lib/portal-sessions";

interface AuthState {
  user: AuthUser | null;
  notificationsCount: number;
  isHydrating: boolean;
  /** The server could not be reached while restoring: the session may still be valid. */
  sessionUnavailable: boolean;
  isAuthenticating: boolean;
  authError: string | null;
  login: (
    email: string,
    password: string,
    expectedRole?: PlatformLoginRole,
    rememberMe?: boolean,
  ) => Promise<AuthUser>;
  restoreSession: () => Promise<void>;
  logout: () => Promise<void>;
  clearSession: () => void;
  clearAuthError: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  notificationsCount: 0,
  isHydrating: platformSession.status === "initializing",
  sessionUnavailable: false,
  isAuthenticating: false,
  authError: null,

  login: async (email, password, expectedRole, rememberMe = false) => {
    set({ isAuthenticating: true, authError: null });
    try {
      const result = await AuthService.login(
        email,
        password,
        expectedRole,
        rememberMe,
      );
      setPlatformAccessToken(result.accessToken, { persist: rememberMe });
      set({
        user: result.user,
        sessionUnavailable: false,
        isAuthenticating: false,
        isHydrating: false,
        authError: null,
      });
      return result.user;
    } catch (error: any) {
      clearPlatformAccessToken();
      const message =
        error?.message || "Unable to sign in to the Platform Portal";
      set({
        user: null,
        isAuthenticating: false,
        isHydrating: false,
        authError: message,
      });
      throw error;
    }
  },

  restoreSession: async () => {
    // Reload: the access token is gone from memory, so restore it through the refresh cookie first.
    if (platformSession.status === "unavailable") await platformSession.retryBootstrap();
    else await platformSession.whenReady();

    if (platformSession.status === "unavailable") {
      set({ user: null, isHydrating: false, sessionUnavailable: true });
      return;
    }
    if (platformSession.status !== "authenticated") {
      set({ user: null, isHydrating: false, sessionUnavailable: false });
      return;
    }

    set({ isHydrating: true, sessionUnavailable: false });
    try {
      const user = await AuthService.me();
      set({ user, isHydrating: false, authError: null });
    } catch (error: any) {
      // 401 (after the client's one refresh attempt) is a dead session; anything else is an outage.
      const outage = error?.status === undefined || error?.status >= 500;
      if (outage) {
        set({ user: null, isHydrating: false, sessionUnavailable: true });
      } else {
        clearPlatformAccessToken();
        set({ user: null, isHydrating: false });
      }
    }
  },

  logout: async () => {
    try {
      await platformSession.signOut(() => AuthService.logout());
    } finally {
      set({ user: null, notificationsCount: 0, authError: null, sessionUnavailable: false });
    }
  },

  clearSession: () => {
    clearPlatformAccessToken();
    set({ user: null, notificationsCount: 0, isHydrating: false, sessionUnavailable: false });
  },

  clearAuthError: () => set({ authError: null }),
}));
