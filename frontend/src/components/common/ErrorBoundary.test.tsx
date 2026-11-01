import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary, isChunkLoadError, reloadOnceForChunkError } from './ErrorBoundary';

const Boom: React.FC<{ message: string }> = ({ message }) => {
  throw new Error(message);
};

describe('ErrorBoundary', () => {
  const reload = vi.fn();
  const originalLocation = window.location;
  beforeEach(() => {
    sessionStorage.clear();
    reload.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    Object.defineProperty(window, 'location', { configurable: true, value: { ...originalLocation, reload } });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  });

  it('detects chunk-load failures', () => {
    expect(isChunkLoadError(new Error('Failed to fetch dynamically imported module: /a.js'))).toBe(true);
    expect(isChunkLoadError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(Object.assign(new Error('x'), { name: 'ChunkLoadError' }))).toBe(true);
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
  });

  it('shows a generic error UI without leaking the raw message', () => {
    render(
      <ErrorBoundary fullPage>
        <Boom message="secret internal detail" />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Something went wrong')).toBeTruthy();
    expect(screen.queryByText(/secret internal detail/)).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads once for a chunk error and then offers a manual reload (no loop)', () => {
    render(
      <ErrorBoundary fullPage>
        <Boom message="Failed to fetch dynamically imported module" />
      </ErrorBoundary>,
    );
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getByText('A new version is available')).toBeTruthy();
    expect(screen.getByRole('button', { name: /reload application/i })).toBeTruthy();
    // a second failure in the same session is guarded
    expect(reloadOnceForChunkError()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
