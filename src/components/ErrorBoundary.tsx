import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('UI ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen bg-[#0B0E14] text-[#F1F5F9] flex items-center justify-center px-6">
          <div className="max-w-lg w-full bg-[#121722] border border-white/10 rounded-xl p-8">
            <h1 className="text-2xl font-semibold mb-2">Something went wrong</h1>
            <p className="text-sm text-[#94A3B8] mb-6 leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium bg-[#E85D3F] hover:bg-[#D44D30] text-white rounded-lg transition-colors cursor-pointer"
            >
              Reload Studio
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
