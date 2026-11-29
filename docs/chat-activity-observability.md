# Chat activity observability

## Purpose

Make long-running chat requests easier to distinguish from an apparently frozen UI without exposing private model reasoning or granting Eve additional authority.

## Current UI behavior

While a request is busy and Eve has not yet emitted an assistant message part, the chat shows an activity line with:

- the current observable activity label (tool names, waiting task names, compaction, or generic thinking);
- elapsed time since the busy state began;
- time since the client last observed a session-view update.

After 60 seconds without an observed session-view update, the label changes to **No recent activity event** and the UI explains that the request may be waiting on a model/tool or the stream may be stalled.

## Interpretation and limitations

These timestamps are client-side observations only. They are not server heartbeats, durable workflow checkpoints, proof that a model request is still executing, or proof that Eve is stuck. A quiet model generation can legitimately emit no intermediate event. A network interruption can also prevent the browser from receiving events while server work continues.

The UI must not label a request definitively stalled or failed based only on elapsed time. Actual failure remains driven by Eve's reported error state. The monitor does not display raw private chain-of-thought; existing user-visible tool/status trace behavior remains unchanged.

## Scope and safety

- No new server endpoint, database, task queue, schedule, polling API, or Worker.
- No model, prompt, tool, memory, permission, financial, or deployment-policy changes.
- No external network requests or paid services.
- No task controls or automatic retries.
- The timer resets when the active request ends; timestamps are not persisted across reloads.
- Full background-task monitoring requires a separately designed durable task record and server-side heartbeat/checkpoint source.
