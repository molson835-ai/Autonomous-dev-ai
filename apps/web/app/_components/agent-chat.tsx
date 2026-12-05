"use client";

import { ClientError, type MessagePart } from "eve/client";
import {
  activeTurn,
  activity,
  failure,
  interaction,
  interactions,
  turns,
  type Activity,
} from "eve/events";
import { useEveAgent } from "eve/react";
import { AlertCircleIcon, BrainIcon, PlusIcon, SquareIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
  ConversationTopFade,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputButton,
  type PromptInputMessage,
  PromptInputSubmit,
  PromptInputTextarea,
  usePromptInputAttachments,
} from "@/components/ai-elements/prompt-input";
import { Button } from "@/components/ui/button";
import { Trace, TraceIcon, TraceLine, TraceTitle } from "@/components/ui/trace";
import { cn } from "@/lib/utils";
import { AgentMessage } from "./agent-message";
import { WEB_CHAT_AGENT } from "@/app/eve-agent";
import { estimateHistoryChars, shouldAutoCompact } from "../../../../agent/lib/context-compaction-policy.mjs";
import OwnerConsole from "@/app/owner/owner-console";

const DEFAULT_AGENT_NAME = "eve-agent";
const AGENT_NAME = WEB_CHAT_AGENT ?? DEFAULT_AGENT_NAME;

export function AgentChat({
  sessionId,
  sessionless = false,
}: {
  readonly sessionId?: string;
  readonly sessionless?: boolean;
}) {
  const [cancellationError, setCancellationError] = useState<string>();
  const [showOwnerWorkspace, setShowOwnerWorkspace] = useState(false);
  const [contextCompactionNotice, setContextCompactionNotice] = useState<string>();
  const [compactionDiagnostics, setCompactionDiagnostics] = useState<{
    readonly status: "not-triggered" | "requested" | "completed" | "failed" | "unconfirmed";
    readonly attemptedAt?: string;
    readonly messageCount: number;
    readonly historyChars: number;
    readonly sessionChanged: boolean | null;
  }>({ status: "not-triggered", messageCount: 0, historyChars: 0, sessionChanged: null });
  const observedSessionId = useRef<string | undefined>(undefined);

  // OAuth callbacks return to the chat route with a result query. Reopen the
  // owner workspace so its session check can display the success or failure.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("owner_auth") || params.has("owner_auth_error")) {
      setShowOwnerWorkspace(true);
    }
  }, []);
  const [hasInputText, setHasInputText] = useState(false);
  const [activityStartedAt, setActivityStartedAt] = useState<number>();
  const [lastActivityAt, setLastActivityAt] = useState<number>();
  const [activityClock, setActivityClock] = useState(() => Date.now());
  const hasSubmittedMessage = useRef(false);
  const attemptedArchiveMessageIds = useRef(new Set<string>());
  const contextCompactionInFlight = useRef(false);
  const lastCompactionMessageCount = useRef(0);
  const replaceSessionRoute = (nextSessionId: string) => {
    if (sessionId !== undefined) return;
    // Framework routers (Next.js, TanStack Router) patch window.history; navigating
    // through them would remount this route and detach the active stream.
    History.prototype.replaceState.call(
      window.history,
      window.history.state,
      "",
      `/s/${encodeURIComponent(nextSessionId)}`,
    );
  };
  const agent = useEveAgent({
    agent: WEB_CHAT_AGENT,
    prewarm: hasInputText,
    initialSession:
      sessionId === undefined
        ? undefined
        : {
            sessionId,
            streamIndex: 0,
          },
    resume: sessionId !== undefined,
    onSessionChange(session) {
      if (session !== undefined) {
        const previousSessionId = observedSessionId.current;
        if (previousSessionId !== undefined && previousSessionId !== session.sessionId) {
          setCompactionDiagnostics((current) => ({ ...current, sessionChanged: true }));
        } else if (previousSessionId === undefined) {
          setCompactionDiagnostics((current) => ({ ...current, sessionChanged: false }));
        }
        observedSessionId.current = session.sessionId;
      }
      if (hasSubmittedMessage.current && session !== undefined) {
        replaceSessionRoute(session.sessionId);
      }
    },
  });

  const isBusy = agent.status === "busy";

  // These timestamps describe observable client events only; they are not server heartbeats.
  useEffect(() => {
    if (!isBusy) {
      setActivityStartedAt(undefined);
      setLastActivityAt(undefined);
      return;
    }
    const now = Date.now();
    setActivityStartedAt((current) => current ?? now);
    setLastActivityAt(now);
    const interval = window.setInterval(() => setActivityClock(Date.now()), 1_000);
    return () => window.clearInterval(interval);
  }, [isBusy]);

  useEffect(() => {
    if (isBusy) setLastActivityAt(Date.now());
  }, [agent.view, isBusy]);
  // A turn waiting on a person is open while the store is idle; it still takes steering and Stop.
  const turnOpen = activeTurn(agent.view) !== undefined;
  const isResuming = agent.status === "resuming";
  const isEmpty = agent.messages.length === 0;
  const lastMessage = agent.messages.at(-1);
  const isPendingAssistantShell =
    lastMessage?.role === "assistant" && lastMessage.parts.length === 0;
  const now = activity(agent.view);
  // Show what the agent is doing until its message has something to show, unless it waits on you.
  const showPendingThinking =
    isBusy &&
    now.kind !== "waiting-on-interaction" &&
    (lastMessage?.role !== "assistant" || isPendingAssistantShell);
  const failed =
    isBusy || isResuming ? undefined : failure(agent.view, turns(agent.view).at(-1)?.turnId);
  const turnFailure =
    failed?.code === "MODEL_CALL_FAILED"
      ? "The model is temporarily unavailable. Please try again."
      : failed?.message;
  const errorMessage = cancellationError ?? agent.error?.message ?? turnFailure;
  const hasConversationContent = sessionless || !isEmpty || errorMessage !== undefined;
  const showConversationLayout = isResuming || hasConversationContent;
  const activeSessionId = sessionId ?? agent.session?.sessionId;

  // Archive completed text-only turns through the owner-authenticated server route.
  // The archive is optional; it never blocks chat when its service is not configured.
  useEffect(() => {
    if (isBusy || turnOpen || !activeSessionId) return;
    const pending = agent.messages.flatMap((message) => {
      if ((message.role !== "user" && message.role !== "assistant") ||
          attemptedArchiveMessageIds.current.has(message.id)) return [];
      const text = message.parts
        .filter((part) => part.type === "text")
        .map((part) => part.type === "text" ? part.text : "")
        .join("\n")
        .trim()
        .slice(0, 6000);
      return text ? [{ id: message.id, role: message.role, content: text }] : [];
    });
    if (pending.length === 0) return;
    for (const message of pending) attemptedArchiveMessageIds.current.add(message.id);
    void (async () => {
      const batches: Array<typeof pending> = [];
      let batch: typeof pending = [];
      for (const message of pending) {
        const candidate = [...batch, message];
        const candidateBytes = new TextEncoder().encode(
          JSON.stringify({ session_id: activeSessionId, messages: candidate }),
        ).byteLength;
        if (batch.length > 0 && (candidate.length > 12 || candidateBytes > 40_000)) {
          batches.push(batch);
          batch = [message];
        } else {
          batch = candidate;
        }
      }
      if (batch.length > 0) batches.push(batch);
      for (const messages of batches) {
        try {
          await fetch("/api/history-archive", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ session_id: activeSessionId, messages }),
          });
        } catch {
          // Archive failure is intentionally non-blocking; a later session reload can retry.
        }
      }
    })();
  }, [activeSessionId, agent.messages, isBusy, turnOpen]);

  // Eve's native compact operation writes a durable summary checkpoint. It
  // preserves system instructions and tools; unlike clearing history, it does
  // not reset the session or discard its durable state.
  useEffect(() => {
    if (isBusy || turnOpen || isResuming || !activeSessionId || contextCompactionInFlight.current) return;
    const historyChars = estimateHistoryChars(agent.messages);
    const messageCount = agent.messages.length;
    if (!shouldAutoCompact({
      messageCount,
      historyChars,
      lastCompactionMessageCount: lastCompactionMessageCount.current,
    })) return;

    contextCompactionInFlight.current = true;
    setCompactionDiagnostics((current) => ({
      ...current,
      status: "requested",
      attemptedAt: new Date().toISOString(),
      messageCount,
      historyChars,
    }));
    setContextCompactionNotice("Compacting older conversation context…");
    void agent.compact()
      .then(async (delivery) => {
        lastCompactionMessageCount.current = messageCount;
        let checkpointOutcome: "completed" | "failed" | "cancelled" | "interrupted" | undefined;
        try {
          for await (const event of delivery.stream()) {
            if (event.type === "context.settled" && event.data.kind === "compaction") {
              checkpointOutcome = event.data.outcome;
            }
          }
        } catch {
          // Acceptance is not completion. Keep the distinction if the event stream is unreadable.
          setCompactionDiagnostics((current) => ({ ...current, status: "unconfirmed" }));
          setContextCompactionNotice("Compaction request accepted; checkpoint completion could not be verified from the event stream.");
          return;
        }

        if (checkpointOutcome === "completed") {
          setCompactionDiagnostics((current) => ({ ...current, status: "completed" }));
          setContextCompactionNotice("Conversation checkpoint completed and was confirmed by Eve's server event.");
        } else if (checkpointOutcome === "failed") {
          setCompactionDiagnostics((current) => ({ ...current, status: "failed" }));
          setContextCompactionNotice("Eve reported that conversation compaction failed; existing history was preserved.");
        } else if (checkpointOutcome === "cancelled" || checkpointOutcome === "interrupted") {
          setCompactionDiagnostics((current) => ({ ...current, status: "unconfirmed" }));
          setContextCompactionNotice(`Compaction was ${checkpointOutcome}; no completed checkpoint was confirmed.`);
        } else {
          setCompactionDiagnostics((current) => ({ ...current, status: "unconfirmed" }));
          setContextCompactionNotice("Compaction request settled without a matching checkpoint-completion event.");
        }
      })
      .catch(() => {
        // A rejected control request is distinct from a server-confirmed checkpoint failure.
        lastCompactionMessageCount.current = messageCount;
        setCompactionDiagnostics((current) => ({ ...current, status: "failed" }));
        setContextCompactionNotice("Compaction request failed before acceptance; existing history was preserved.");
      })
      .finally(() => {
        contextCompactionInFlight.current = false;
      });
  }, [activeSessionId, agent, agent.messages, isBusy, isResuming, turnOpen]);
  // A session that ended outside eve never settles its requests, so they stay open, yet it
  // accepts no answer. Once the server says so, stop offering them.
  const sessionEnded =
    agent.error instanceof ClientError && agent.error.code === "session_not_active";
  // Answers are accepted while work runs; the server's settlement closes each request.
  const canRespond = (interactionId: string) =>
    !isResuming && !sessionEnded && interaction(agent.view, interactionId)?.status === "open";
  // A tool call can ask several questions at once, and its message part holds only the latest.
  const questionsFor = (callId: string) =>
    interactions(agent.view).filter(
      (input) => input.request.kind === "question" && input.call?.callId === callId,
    );

  const requestCancellation = () => {
    setCancellationError(undefined);
    void agent.cancel().catch((error: unknown) => {
      setCancellationError(toErrorMessage(error));
    });
  };

  const handleSubmit = async (message: PromptInputMessage) => {
    const text = message.text.trim();
    if ((text.length === 0 && message.files.length === 0) || isResuming) return;

    setHasInputText(false);
    setCancellationError(undefined);
    hasSubmittedMessage.current = true;
    if (agent.session !== undefined) replaceSessionRoute(agent.session.sessionId);
    const options = turnOpen ? { turnPolicy: "steer" as const } : undefined;

    if (message.files.length === 0) {
      await agent.send(text, options);
      return;
    }

    const parts: MessagePart[] = [];
    if (text.length > 0) {
      parts.push({ text, type: "text" });
    }
    for (const file of message.files) {
      parts.push({
        data: file.url,
        filename: file.filename,
        mediaType: file.mediaType,
        type: "file",
      });
    }

    await agent.send(parts, options);
  };

  const composer = (
    <PromptInput onSubmit={handleSubmit}>
      <PromptInputTextarea
        disabled={isResuming}
        onChange={(event) => setHasInputText(event.currentTarget.value.trim().length > 0)}
        placeholder="Send a message…"
      />
      <ComposerAction
        hasInputText={hasInputText}
        canCancel={turnOpen}
        isResuming={isResuming}
        onCancel={requestCancellation}
      />
    </PromptInput>
  );

  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
      <ChatHeader canStartNewChat={activeSessionId !== undefined} onOwnerWorkspace={() => setShowOwnerWorkspace(value => !value)} />
      {contextCompactionNotice ? <p role="status" className="px-4 py-1 text-center text-xs text-muted-foreground">{contextCompactionNotice}</p> : null}
      <details className="mx-auto mt-14 w-full max-w-3xl px-4 pb-1 text-xs text-muted-foreground">
        <summary className="cursor-pointer">Compaction diagnostics (this page only)</summary>
        <div className="grid gap-1 py-2" aria-live="polite">
          <p>Session present: {activeSessionId ? "yes" : "no"}</p>
          <p>Session changed during this page: {compactionDiagnostics.sessionChanged === null ? "not observed" : compactionDiagnostics.sessionChanged ? "yes" : "no"}</p>
          <p>Current messages: {agent.messages.length}</p>
          <p>Measured serialized history characters: {Number.isFinite(estimateHistoryChars(agent.messages)) ? estimateHistoryChars(agent.messages) : "unavailable"}</p>
          <p>Last automatic compaction attempt: {compactionDiagnostics.status}</p>
          <p>Attempt time: {compactionDiagnostics.attemptedAt ?? "none"}</p>
          <p>Counts at attempt: {compactionDiagnostics.status === "not-triggered" ? "none" : compactionDiagnostics.messageCount}</p>
          <p>History characters at attempt: {compactionDiagnostics.status === "not-triggered" ? "none" : compactionDiagnostics.historyChars}</p>
          <p>Checkpoint completion: {compactionDiagnostics.status === "completed" ? "confirmed by Eve server event" : compactionDiagnostics.status === "failed" ? "failure reported" : compactionDiagnostics.status === "unconfirmed" ? "not confirmed" : compactionDiagnostics.status === "requested" ? "waiting for server event" : "not attempted"}.</p>
          <p>Diagnostics are held in page memory only; no conversation content or session ID is recorded.</p>
        </div>
      </details>
      {showOwnerWorkspace ? (
        <section className="fixed inset-0 z-30 overflow-y-auto bg-background pt-14" aria-label="Eve owner workspace">
          <div className="sticky top-0 z-10 flex justify-end border-b bg-background px-4 py-2">
            <Button size="sm" variant="outline" onClick={() => setShowOwnerWorkspace(false)}>Back to Eve chat</Button>
          </div>
          <OwnerConsole />
        </section>
      ) : null}

      {showConversationLayout ? (
        <Conversation
          className="min-h-0 flex-1"
          initial={sessionId === undefined ? undefined : false}
          resize={activeSessionId === undefined ? "smooth" : "instant"}
          scrollRestorationKey={
            isEmpty || activeSessionId === undefined
              ? undefined
              : `eve:web-chat-scroll:${activeSessionId}`
          }
        >
          <ConversationTopFade className="top-14" />
          <ConversationContent className="mx-auto w-full max-w-3xl gap-6 px-4 pt-20 pb-36 sm:px-6">
            {agent.messages.map((message) =>
              showPendingThinking &&
              isPendingAssistantShell &&
              message.id === lastMessage.id ? null : (
                <AgentMessage
                  canRespond={canRespond}
                  key={message.id}
                  message={message}
                  questionsFor={questionsFor}
                  view={agent.view}
                  onAnswers={async (answers) => {
                    setCancellationError(undefined);
                    await agent.respond(answers).catch((cause: unknown) => {
                      setCancellationError(
                        cause instanceof Error ? cause.message : "Unable to submit the answer.",
                      );
                    });
                  }}
                />
              ),
            )}
            {showPendingThinking ? (
              <PendingActivity
                activity={now}
                elapsedSeconds={activityStartedAt === undefined ? 0 : Math.floor((activityClock - activityStartedAt) / 1_000)}
                secondsSinceEvent={lastActivityAt === undefined ? 0 : Math.max(0, Math.floor((activityClock - lastActivityAt) / 1_000))}
              />
            ) : null}
            {errorMessage ? <ErrorMessage message={errorMessage} /> : null}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>
      ) : null}

      <div
        className={cn(
          "mx-auto w-full px-4 sm:px-6",
          showConversationLayout
            ? "fixed bottom-0 left-1/2 z-20 max-w-3xl -translate-x-1/2 bg-gradient-to-t from-background via-background to-transparent pt-4 pb-6"
            : "flex max-w-xl flex-1 flex-col items-center justify-center gap-8 pb-[10vh]",
        )}
      >
        {showConversationLayout ? null : (
          <div className="flex flex-col items-center gap-3 text-center">
            <h1 className="font-medium text-5xl tracking-tighter">{AGENT_NAME}</h1>
            <p className="max-w-sm text-sm text-muted-foreground">
              Talk directly with Eve. Sign in to let her start work covered by your approved goals.
            </p>
          </div>
        )}
        <div className="w-full">{composer}</div>
      </div>
    </main>
  );
}

function ComposerAction({
  hasInputText,
  canCancel,
  isResuming,
  onCancel,
}: {
  readonly hasInputText: boolean;
  readonly canCancel: boolean;
  readonly isResuming: boolean;
  readonly onCancel: () => void;
}) {
  const attachments = usePromptInputAttachments();
  const canSubmit = hasInputText || attachments.files.length > 0;

  if (!canCancel || canSubmit) {
    return <PromptInputSubmit disabled={isResuming} />;
  }

  return (
    <PromptInputButton
      aria-label="Stop"
      className="absolute right-2.5 bottom-2.5"
      onClick={onCancel}
      variant="outline"
    >
      <SquareIcon className="size-3 fill-current" />
    </PromptInputButton>
  );
}

function ErrorMessage({ message }: { readonly message: string }) {
  return (
    <Message className="max-w-full" from="assistant">
      <MessageContent>
        <div
          className="flex w-full items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm"
          role="alert"
        >
          <AlertCircleIcon className="mt-0.5 size-4 shrink-0 text-destructive" />
          <div>
            <p className="font-medium">Request failed</p>
            <p className="mt-0.5 text-muted-foreground">{message}</p>
          </div>
        </div>
      </MessageContent>
    </Message>
  );
}

function ChatHeader({ canStartNewChat, onOwnerWorkspace }: { readonly canStartNewChat: boolean; readonly onOwnerWorkspace: () => void }) {
  return (
    <header className="pointer-events-none fixed top-0 right-0 left-0 z-20 h-14">
      <div className="relative mx-auto flex h-full w-full max-w-3xl items-center justify-center bg-background px-24">
        <span className="truncate text-muted-foreground text-sm">{AGENT_NAME}</span>
        <div className="pointer-events-auto fixed top-3 right-4 flex items-center gap-1">
          <Button size="sm" variant="outline" onClick={onOwnerWorkspace}>Owner workspace</Button>
          {canStartNewChat ? (
            <Button
              aria-label="Start a new chat"
              className="pr-3"
              onClick={() => window.location.assign("/s")}
              size="sm"
              type="button"
              variant="ghost"
            >
              <PlusIcon className="size-4" />
              <span className="hidden font-normal text-sm sm:inline">New chat</span>
            </Button>
          ) : null}
        </div>
      </div>
    </header>
  );
}

function PendingActivity({
  activity,
  elapsedSeconds,
  secondsSinceEvent,
}: {
  readonly activity: Activity;
  readonly elapsedSeconds: number;
  readonly secondsSinceEvent: number;
}) {
  const mayBeStalled = secondsSinceEvent >= 60;
  return (
    <Message aria-live="polite" from="assistant">
      <MessageContent>
        <Trace>
          <TraceLine status="running">
            <TraceIcon>
              <BrainIcon />
            </TraceIcon>
            <TraceTitle>{mayBeStalled ? "No recent activity event" : activityLabel(activity)}</TraceTitle>
            <p className="text-xs text-muted-foreground">
              Elapsed {formatElapsed(elapsedSeconds)} · Last event {formatElapsed(secondsSinceEvent)} ago
            </p>
          </TraceLine>
        </Trace>
        {mayBeStalled ? (
          <p className="mt-2 text-xs text-muted-foreground">
            Eve may still be waiting on a model or tool, or the stream may be stalled. This timer only tracks events received by this page; it cannot confirm server-side progress.
          </p>
        ) : null}
      </MessageContent>
    </Message>
  );
}

function formatElapsed(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes}m ${seconds.toString().padStart(2, "0")}s` : `${seconds}s`;
}

function activityLabel(activity: Activity): string {
  switch (activity.kind) {
    case "calling":
      return activity.names.join(", ");
    case "waiting-on-tasks":
      return `Waiting on ${activity.tasks.map((task) => task.name).join(", ")}`;
    case "compacting":
      return "Compacting the conversation";
    default:
      return "Thinking";
  }
}

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unable to cancel the response.";
}
