# Automatic Eve session compaction

## Behavior

The web chat uses Eve's native `agent.compact()` operation after a session is idle, has no open human-input interaction, and has accumulated at least 8 messages and 12,000 serialized message-part characters. After a compaction request, it waits for at least 4 additional messages before attempting another.

Eve writes a durable summary checkpoint rather than clearing the session. System-role instructions, tools, skills, application-defined durable state, and the session identity remain in place. User-role history may be represented by the summary, so critical owner preferences and safety rules must remain in the authored system/developer instructions as well.

## Failure behavior

If compaction fails before a checkpoint, Eve retains the previous history. The chat reports that compaction did not complete and does not repeatedly retry on every render; it waits for more messages before another attempt.

## Limits

This reduces accumulated conversation history on longer sessions. It does not reduce the fixed system instructions or tool schemas, and therefore does not guarantee that a first-turn request or a request with oversized static context will fit Groq's 8,000 TPM limit. The 6,000-token preflight guard remains fail-closed. The compaction operation itself may use the configured model and must be verified in runtime before treating the TPM issue as resolved.

The separate D1 archive remains optional and independently gated. It is not required for native Eve compaction.

## Checkpoint confirmation

The web chat treats the return from `agent.compact()` as request acceptance only. It then reads the returned delivery stream and looks for `context.settled` with `kind: "compaction"`. Only `outcome: "completed"` is displayed as a confirmed checkpoint. A failed outcome is reported as a failure; an unreadable or missing terminal event remains unconfirmed. The diagnostic is page-local and does not record conversation content or the session ID.
