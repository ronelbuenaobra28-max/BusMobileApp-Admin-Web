import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, Home, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Catches a crash while drawing a page and shows a way out instead of a
 *  blank screen. `resetKey` (the current path) clears it on navigation. */
export class ErrorBoundary extends Component<
  { children: ReactNode; resetKey?: string; fullScreen?: boolean },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Page crashed:", error, info.componentStack);
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div
        role="alert"
        className={
          this.props.fullScreen
            ? "flex min-h-screen items-center justify-center bg-slate-50 p-6"
            : "flex h-full items-center justify-center p-6"
        }
      >
        <div className="max-w-md text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-50">
            <AlertTriangle className="h-6 w-6 text-red-600" />
          </div>
          <h1 className="text-lg font-semibold text-slate-900">This page ran into a problem</h1>
          <p className="mt-2 text-sm text-slate-600">
            Something went wrong while showing this page. Your data is safe. Reload to try again, or go back to the
            start.
          </p>
          <div className="mt-6 flex justify-center gap-2">
            <Button onClick={() => window.location.reload()}>
              <RefreshCcw className="mr-2 h-4 w-4" /> Reload page
            </Button>
            <Button variant="outline" className="bg-white" onClick={() => window.location.assign("/")}>
              <Home className="mr-2 h-4 w-4" /> Go to start
            </Button>
          </div>
        </div>
      </div>
    );
  }
}
