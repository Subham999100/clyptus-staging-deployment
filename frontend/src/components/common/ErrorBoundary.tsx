import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallbackMessage?: string;
  /** Root-level boundary: fills the viewport and recovers from stale-chunk failures. */
  fullPage?: boolean;
}

const CHUNK_RELOAD_FLAG = 'clyptus:chunk-reload-attempted';

/** True for the errors browsers raise when a lazy-loaded chunk is missing (e.g. after a deploy). */
export function isChunkLoadError(error: unknown): boolean {
  const text = `${(error as Error)?.name ?? ''} ${(error as Error)?.message ?? ''}`;
  return /ChunkLoadError|Loading chunk [\w-]+ failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/i.test(text);
}

/** Reloads once per session for a chunk failure; returns false if already tried (prevents reload loops). */
export function reloadOnceForChunkError(): boolean {
  try {
    if (sessionStorage.getItem(CHUNK_RELOAD_FLAG)) return false;
    sessionStorage.setItem(CHUNK_RELOAD_FLAG, '1');
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Unhandled UI error caught by ErrorBoundary:', error, errorInfo);
    if (this.props.fullPage && isChunkLoadError(error)) reloadOnceForChunkError();
  }

  public componentDidMount() {
    // A successful render clears the flag so a later deploy can recover again.
    if (this.props.fullPage) {
      window.setTimeout(() => {
        try {
          if (!this.state.hasError) sessionStorage.removeItem(CHUNK_RELOAD_FLAG);
        } catch {
          // storage unavailable
        }
      }, 10_000);
    }
  }

  public handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  public render() {
    if (this.state.hasError) {
      const chunkError = isChunkLoadError(this.state.error);
      return (
        <div role="alert" className={`${this.props.fullPage ? 'min-h-screen' : 'min-h-[300px]'} w-full p-8 flex flex-col items-center justify-center text-center`}>
          <div className="w-12 h-12 rounded-xl bg-danger-soft border border-danger flex items-center justify-center text-danger mb-4">
            <AlertCircle className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="text-lg font-bold text-ink mb-2">
            {chunkError ? 'A new version is available' : 'Something went wrong'}
          </h2>
          <p className="text-sm text-muted max-w-md mb-6">
            {chunkError
              ? 'Part of the application could not be loaded, most likely because it was updated. Reload to continue.'
              : this.props.fallbackMessage || 'An unexpected error occurred while displaying this section.'}
          </p>
          <div className="flex gap-3">
            {!chunkError && (
              <button
                onClick={this.handleReset}
                className="button button-primary button-small flex items-center gap-2"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Try again
              </button>
            )}
            <button
              onClick={() => window.location.reload()}
              className={`button button-small ${chunkError ? 'button-primary' : 'button-secondary'}`}
            >
              Reload application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
