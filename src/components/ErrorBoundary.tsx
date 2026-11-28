import React, { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected error occurred.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('VehicleCare ErrorBoundary caught an error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-light-surface text-light-on-surface">
          <div className="max-w-lg w-full rounded-xl bg-light-surface-container-lowest/90 backdrop-blur-xl border border-light-outline-variant p-6 shadow-sm flex flex-col gap-4">
            <div className="flex items-center gap-3 text-light-error">
              <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                error
              </span>
              <h1 className="font-headline text-headline-md">Application Error</h1>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant break-words">
              {this.state.errorMessage}
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                className="rounded-full bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary"
              >
                Try Again
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
