"use client";

import { Component, Fragment } from "react";
import type { ReactNode, ErrorInfo } from "react";
import { useI18n } from "@/i18n/provider";

export function SectionErrorRecovery({
  detail,
  onRetry,
}: {
  detail?: string | null;
  onRetry: () => void;
}) {
  const { t: tr } = useI18n();

  return (
    <div
      role="alert"
      className="panel my-4 flex flex-col items-center justify-center p-6 text-center"
    >
      <p className="text-xs font-semibold uppercase tracking-widest text-danger">
        {tr("Something went wrong")}
      </p>
      <h3 className="mt-2 text-lg font-semibold text-fg">
        {tr("We couldn't load this section.")}
      </h3>
      {detail ? (
        <p className="mono mt-1 max-w-prose text-xs text-danger">
          {detail}
        </p>
      ) : null}
      <div className="mt-4">
        <button type="button" className="btn-primary" onClick={onRetry}>
          {tr("Try again")}
        </button>
      </div>
    </div>
  );
}

export class SectionErrorBoundary extends Component<
  { children: ReactNode; onRetry?: () => void },
  { error: Error | null; attempt: number }
>
{
  state: { error: Error | null; attempt: number } = { error: null, attempt: 0 };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("SectionErrorBoundary caught an error:", error, errorInfo.componentStack);
  }

  private retry = () => {
    this.props.onRetry?.();
    this.setState((state) => ({ error: null, attempt: state.attempt + 1 }));
  };

  render() {
    if (this.state.error) {
      return (
        <SectionErrorRecovery
          onRetry={this.retry}
          detail={this.state.error.message}
        />
      );
    }
    return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
  }
}
