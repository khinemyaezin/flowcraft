import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Flowcraft crashed while rendering.', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="loading-screen">
        <div className="error-mark">
          <AlertTriangle size={26} />
        </div>
        <h1>Something went wrong</h1>
        <p>
          Your documents are still stored in this browser. Reload the page to keep editing — the
          last change may not have been saved.
        </p>
        <button
          type="button"
          className="button primary"
          onClick={() => window.location.reload()}
        >
          Reload Flowcraft
        </button>
      </div>
    );
  }
}
