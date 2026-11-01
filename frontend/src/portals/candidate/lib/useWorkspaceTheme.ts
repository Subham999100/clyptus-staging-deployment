// ============================================================
// Clyptus Job Portal - Candidate Portal
// useWorkspaceTheme — scopes the 2026 workspace palette (candidate.css,
// .candidate-workspace-theme) to the redesigned pages while they are mounted.
// ============================================================

import { useEffect } from 'react';

export const WORKSPACE_THEME_CLASS = 'candidate-workspace-theme';

export function useWorkspaceTheme() {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add(WORKSPACE_THEME_CLASS);
    return () => root.classList.remove(WORKSPACE_THEME_CLASS);
  }, []);
}
