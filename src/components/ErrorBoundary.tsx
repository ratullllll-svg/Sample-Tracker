import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      isQuotaError: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error?.message || 'An unexpected error occurred.';
    let display = raw;
    try {
      const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
      if (parsed && typeof parsed.error === 'string') {
        display = parsed.error;
      }
    } catch {
      // Non-JSON error message
    }
    const lower = display.toLowerCase();
    const isQuotaError =
      lower.includes('resource-exhausted') ||
      lower.includes('quota') ||
      lower.includes('daily limit');

    return {
      hasError: true,
      message: display,
      isQuotaError,
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen liquid-canvas flex items-center justify-center p-6 text-slate-900 dark:text-slate-50">
        <div className="liquid-modal rounded-3xl max-w-md w-full p-6 space-y-4">
          <h1 className="text-lg font-bold tracking-tight">
            {this.state.isQuotaError ? 'Cloud Quota Limit Reached' : 'Something Went Wrong'}
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {this.state.isQuotaError
              ? 'This app has exceeded its free daily Firestore usage quota. Quota resets tomorrow, or you can upgrade to Firestore Enterprise in Firebase.'
              : this.state.message}
          </p>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '', isQuotaError: false })}
              className="liquid-btn px-4 py-2 rounded-full text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 cursor-pointer"
            >
              Try Again
            </button>
          </div>
        </div>
      </div>
    );
  }
}
