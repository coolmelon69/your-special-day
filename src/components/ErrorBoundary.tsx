import { Component, Fragment, type ErrorInfo, type ReactNode } from "react";
import { Copy, RotateCcw, TriangleAlert } from "lucide-react";
import { resetKeysChanged } from "@/utils/errorBoundaryReset";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  /** When any of these change (the route, say), a caught error is cleared so
   *  moving to another page shows that page instead of the error screen. */
  resetKeys?: readonly unknown[];
}

interface State {
  hasError: boolean;
  error?: Error;
  componentStack?: string;
  /** Bumped by "Try again" and used as the children's key, so they remount
   *  from scratch. Clearing hasError alone re-renders the same broken tree,
   *  which throws again straight away. */
  attempt: number;
}

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, attempt: 0 };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Error caught by boundary:", error, errorInfo);
    this.setState({ componentStack: errorInfo?.componentStack ?? undefined });
  }

  componentDidUpdate(prevProps: Props) {
    if (this.state.hasError && resetKeysChanged(prevProps.resetKeys, this.props.resetKeys)) {
      this.reset();
    }
  }

  reset = () => {
    this.setState((s) => ({
      hasError: false,
      error: undefined,
      componentStack: undefined,
      attempt: s.attempt + 1,
    }));
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      
      // Rendered on-screen (not just console) so failures on a phone,
      // where there is no devtools, are still readable and copyable.
      const details = [
        this.state.error?.name && `${this.state.error.name}: ${this.state.error.message}`,
        this.state.error?.stack,
        this.state.componentStack && `--- component stack ---${this.state.componentStack}`,
      ]
        .filter(Boolean)
        .join("\n\n");

      // Top padding clears the fixed nav, which stays on screen above a crashed page.
      return (
        <div className="px-6 pb-6 pt-24 md:px-8 md:pb-8 md:pt-28 max-w-2xl mx-auto">
          <div className="flex items-center gap-2 mb-3">
            <TriangleAlert className="w-5 h-5 text-destructive" />
            <h2 className="text-xl font-bold text-foreground">Something went wrong</h2>
          </div>
          <p className="text-muted-foreground mb-4">
            {this.state.error?.message || "An unexpected error occurred"}
          </p>
          {details && (
            <pre className="mb-4 max-h-72 overflow-auto rounded-lg border border-border bg-muted/40 p-3 text-left font-mono text-[11px] leading-relaxed text-muted-foreground whitespace-pre-wrap break-words select-all">
              {details}
            </pre>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => navigator.clipboard?.writeText(details)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-[10px] border border-border text-sm font-medium text-foreground hover:bg-muted/50 transition"
            >
              <Copy className="w-4 h-4" />
              Copy details
            </button>
            <button
              onClick={this.reset}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-[10px] bg-primary text-primary-foreground text-sm font-medium hover:brightness-95 transition"
            >
              <RotateCcw className="w-4 h-4" />
              Try again
            </button>
          </div>
        </div>
      );
    }

    return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
  }
}

export default ErrorBoundary;




