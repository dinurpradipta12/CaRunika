import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { applyAppUpdate } from '@/services/app/updateChecker';
import { Button } from './Button';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

function isChunkLoadError(message: string): boolean {
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk|Expected a JavaScript|MIME type of "text\/html"|Unable to preload CSS|Cannot read properties of undefined \(reading 'default'\)|undefined is not an object \(evaluating '[^']*\.default'\)/i.test(
    message
  );
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    if (import.meta.env.DEV) {
      console.error('ErrorBoundary caught error:', error, info);
    }
    if (typeof window !== 'undefined' && isChunkLoadError(error.message || '')) {
      try {
        const lastReload = Number(window.sessionStorage.getItem('cozel_chunk_reload_at') || '0');
        if (Date.now() - lastReload > 15_000) {
          window.sessionStorage.setItem('cozel_chunk_reload_at', String(Date.now()));
          void applyAppUpdate('Memuat versi Cozel terbaru...');
        }
      } catch {
        // Ignore storage restrictions
      }
    }
  }

  render() {
    if (this.state.hasError) {
      const chunkErr = isChunkLoadError(this.state.errorMessage);
      return (
        <div className="flex min-h-[280px] flex-col items-center justify-center rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-8 text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--danger-soft)] text-[var(--danger-color)]">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            {this.props.fallbackTitle || 'Something went wrong'}
          </h2>
          <p className="mt-1 max-w-md text-sm text-[var(--text-secondary)]">
            {chunkErr
              ? 'Versi aplikasi baru telah tersedia. Muat ulang halaman untuk melanjutkan.'
              : this.state.errorMessage}
          </p>
          <Button
            className="mt-4"
            variant="secondary"
            onClick={() => {
              if (chunkErr && typeof window !== 'undefined') {
                void applyAppUpdate('Memuat versi Cozel terbaru...');
              } else {
                this.setState({ hasError: false, errorMessage: '' });
              }
            }}
          >
            <RotateCcw className="h-4 w-4" />
            {chunkErr ? 'Muat Ulang Halaman' : 'Try Again'}
          </Button>
        </div>
      );
    }

    return this.props.children;
  }
}
