import { Component, type ErrorInfo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

type Translate = (key: string, options?: Record<string, unknown>) => string;

interface BoundaryImplProps {
  t: Translate;
  onReset?: () => void;
  children: ReactNode;
}

interface BoundaryState {
  error: Error | null;
}

/**
 * React error boundary. Catches render/lifecycle errors from the routed pages
 * and shows a localized fallback with a "try again" action instead of a blank
 * screen. The nav shell stays mounted because this boundary wraps only the
 * page <Routes> subtree.
 */
class ErrorBoundaryImpl extends Component<BoundaryImplProps, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // eslint-disable-next-line no-console
    console.error("ErrorBoundary caught an error:", error, info.componentStack);
  }

  handleReset = () => {
    this.setState({ error: null });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div
        role="alert"
        className="mx-auto my-16 flex max-w-md flex-col items-center gap-3 rounded-xl border bg-card p-8 text-center text-card-foreground shadow-sm"
      >
        <div className="text-3xl">⚠️</div>
        <h2 className="text-lg font-semibold">
          {this.props.t("errors.genericTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {this.props.t("errors.generic")}
        </p>
        <button
          type="button"
          onClick={this.handleReset}
          className="mt-2 inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          {this.props.t("errors.reload")}
        </button>
      </div>
    );
  }
}

export function ErrorBoundary({
  children,
  onReset,
}: {
  children: ReactNode;
  onReset?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <ErrorBoundaryImpl t={t} onReset={onReset}>
      {children}
    </ErrorBoundaryImpl>
  );
}
