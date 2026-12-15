import { Component, type ErrorInfo, type ReactNode } from 'react';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Application render failed:', error, errorInfo.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-[#FAF8F5] px-6 text-[#1A1715] dark:bg-[#12100E] dark:text-[#F4EFE8]">
          <section className="w-full max-w-lg space-y-4 text-center" role="alert">
            <p className="text-sm font-medium text-[#8F6235] dark:text-[#C89B68]">New Midtown Cairo</p>
            <h1 className="text-balance text-2xl font-semibold">This page could not be displayed</h1>
            <p className="text-sm leading-relaxed text-stone-600 dark:text-stone-400">
              The page encountered an unexpected problem. Reload to try again.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#8F6235] px-5 py-2 text-sm font-medium text-white hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8F6235]"
            >
              Reload page
            </button>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}
