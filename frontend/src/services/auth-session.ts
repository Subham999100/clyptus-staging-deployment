import { platformSession } from "../lib/portal-sessions";

// Platform access token: in memory only; restored through the HttpOnly refresh cookie.
export const getPlatformAccessToken = () => platformSession.getToken();
export const setPlatformAccessToken = (token: string, options?: { persist?: boolean }) =>
  platformSession.setSession(token, options);
export const clearPlatformAccessToken = () => platformSession.clear();

// A non-secret hint only: "a session may be restorable". The session itself lives in an HttpOnly cookie.
export function hasRememberedSession() {
  return platformSession.hasHint();
}
