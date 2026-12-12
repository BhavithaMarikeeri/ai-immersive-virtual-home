import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('UI ErrorBoundary caught:', error, info.componentStack);
  }

  override render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-ink text-foam">
          <div className="glass max-w-md w-full rounded-2xl p-6 space-y-4 text-center">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-[#ff8b7a]/15 text-[#ff8b7a] flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="font-display text-xl font-semibold">Something went off-plan</h1>
            <p className="text-xs text-mute break-words">{this.state.error.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ error: null });
                window.location.assign('/');
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-[#E8B86D] text-[#070B14] px-4 py-2 text-sm font-semibold"
            >
              <RotateCcw className="w-4 h-4" />
              Reload studio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
