"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { readonly children: ReactNode };
type State = { readonly error: Error | null; readonly componentStack: string };

export class AgentChatErrorBoundary extends Component<Props, State> {
  state: State = { error: null, componentStack: "" };

  static getDerivedStateFromError(error: Error): State {
    return { error, componentStack: "" };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    const componentStack = info.componentStack ?? "";
    // Browser-only diagnostic. Do not send user content or diagnostics to a server.
    console.error("EVE_CHAT_REACT_ERROR", {
      name: error.name,
      message: error.message,
      stack: error.stack,
      componentStack,
    });
    this.setState({ error, componentStack });
  }

  render() {
    const { error, componentStack } = this.state;
    if (error !== null) {
      const diagnostic = [
        "EVE_CHAT_REACT_ERROR",
        `name: ${error.name}`,
        `message: ${error.message}`,
        `stack: ${error.stack ?? "unavailable"}`,
        `componentStack: ${componentStack || "unavailable"}`,
      ].join("\n");

      return (
        <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-4 p-4">
          <h1 className="text-xl font-semibold">Chat interface error</h1>
          <p className="text-sm">
            The chat stopped after a client-side error. Copy the diagnostic below and send it
            with the time the error occurred. No conversation content is included intentionally.
          </p>
          <textarea
            aria-label="React error diagnostic"
            className="min-h-72 w-full rounded border bg-transparent p-3 font-mono text-xs"
            readOnly
            rows={16}
            value={diagnostic}
          />
          <button
            className="w-fit rounded border px-4 py-2 text-sm"
            onClick={() => {
              void navigator.clipboard?.writeText(diagnostic).catch(() => undefined);
            }}
            type="button"
          >
            Copy diagnostic
          </button>
        </main>
      );
    }
    return this.props.children;
  }
}
