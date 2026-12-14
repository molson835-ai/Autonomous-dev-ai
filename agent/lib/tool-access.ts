import { env } from "node:process";

type AuthPrincipal = {
  authenticator?: string;
  principalType?: string;
  principalId?: string;
} | null | undefined;

type ToolAccessContext = {
  session: {
    auth?: { current?: AuthPrincipal };
    schedule?: { definition?: string } | null;
  };
  turn?: { input?: unknown } | null;
};

type ToolAccessDecision = {
  allowed: boolean;
  reason:
    | "explicit_read_only_turn"
    | "explicit_task_lifecycle_authorization"
    | "non_production_environment"
    | "verified_owner"
    | "trusted_service"
    | "scheduled_owner_work_loop"
    | "unauthorized_principal";
};

function collectText(value: unknown, depth = 0): string {
  if (depth > 6 || value == null) return "";
  if (typeof value === "string") return value.slice(0, 20_000);
  if (Array.isArray(value)) return value.slice(0, 30).map(item => collectText(item, depth + 1)).join("\n");
  if (typeof value === "object") {
    return Object.values(value as Record<string, unknown>)
      .slice(0, 30)
      .map(item => collectText(item, depth + 1))
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

/**
 * Fail closed for an explicitly read-only current turn, regardless of caller
 * role. A prohibition scoped to other/another/unrelated resources must not
 * suppress a separately authorized, bounded operation on the named resource.
 */
export function isExplicitReadOnlyTurn(input: unknown): boolean {
  const text = collectText(input);
  const absoluteReadOnly =
    /\bread[\s-]?only\b|\bno\s+(?:writes?|writing|mutations?|changes?)\b|\bwithout\s+(?:writing|saving|recording|modifying|changing|persisting)\b/i;

  if (absoluteReadOnly.test(text)) return true;

  const prohibitedWrite =
    /\bdo\s+not\s+(?:write|save|record|modify|change|create|persist|delete|overwrite|approve)\b|\bdon['’]t\s+(?:write|save|record|modify|change|create|persist|delete|overwrite|approve)\b/i;

  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .some(sentence => {
      if (!prohibitedWrite.test(sentence)) return false;
      if (/\b(?:another|other|unrelated)\b/i.test(sentence)) return false;

      // Restrictions on creating/changing goals, scopes, or accounts are not blanket
      // read-only instructions; they must not hide unrelated authorized tools.
      if (/\b(?:create|widen|modify|change|delete|approve)\b[^.!?\n]{0,100}\b(?:goals?|scopes?|accounts?)\b/i.test(sentence)) {
        return false;
      }

      // "Do not modify existing records" protects prior data but does not
      // prohibit appending a separately authorized new record. A combined
      // create-and-protect-existing-records prohibition remains global.
      const scopedExistingRecordProtection =
        /\b(?:modify|change|delete|overwrite|approve)\b[^.!?\n]{0,100}\bexisting\b/i.test(sentence) &&
        !/\b(?:write|save|record|create|persist)\b/i.test(sentence);

      return !scopedExistingRecordProtection;
    });
}

/**
 * Identify only the framework-owned scheduled work loop. This lets read-only
 * queue inspection remain available in owner chat while preventing a schedule
 * from burning its bounded turn repeatedly enumerating tasks instead of
 * claiming exactly one task.
 */
export function isScheduledOwnerWorkLoop(context: ToolAccessContext): boolean {
  const principal = context.session.auth?.current;
  return context.session.schedule?.definition === "owner-approved-work-loop" &&
    principal?.authenticator === "app" &&
    principal.principalId === "eve:app" &&
    principal.principalType === "runtime";
}

/**
 * Return a bounded, non-sensitive reason for stateful-tool availability.
 * Callers may log this decision without exposing prompt text or principal IDs.
 */
export function getTaskClaimToolAccessDecision(context: ToolAccessContext): ToolAccessDecision {
  if (isExplicitReadOnlyTurn(context.turn?.input)) {
    return { allowed: false, reason: "explicit_read_only_turn" };
  }
  if (env.VERCEL_ENV !== "production") {
    return { allowed: false, reason: "non_production_environment" };
  }

  const principal = context.session.auth?.current;
  const ownerId = env.OWNER_GITHUB_ID;
  const verifiedOwner =
    principal?.authenticator === "github-owner" &&
    principal.principalType === "user" &&
    !!ownerId &&
    principal.principalId === ownerId;
  if (verifiedOwner) return { allowed: true, reason: "verified_owner" };

  if (principal?.principalType === "service") {
    return { allowed: true, reason: "trusted_service" };
  }

  // Schedule metadata alone is not authorization. Require the framework's
  // exact schedule definition and Eve app principal together.
  if (isScheduledOwnerWorkLoop(context)) {
    return { allowed: true, reason: "scheduled_owner_work_loop" };
  }

  return { allowed: false, reason: "unauthorized_principal" };
}

/**
 * Permit task-lifecycle tools during a narrowly scoped repository-inspection
 * turn only when the verified owner explicitly authorizes a bounded task action.
 * This exception never enables repository writes or unrelated stateful tools.
 */
export function getTaskLifecycleToolAccessDecision(context: ToolAccessContext): ToolAccessDecision {
  const ordinaryDecision = getTaskClaimToolAccessDecision(context);
  if (ordinaryDecision.allowed) return ordinaryDecision;
  if (ordinaryDecision.reason !== "explicit_read_only_turn") return ordinaryDecision;

  const principal = context.session.auth?.current;
  const ownerId = env.OWNER_GITHUB_ID;
  const verifiedOwner =
    principal?.authenticator === "github-owner" &&
    principal.principalType === "user" &&
    !!ownerId &&
    principal.principalId === ownerId;
  if (!verifiedOwner || env.VERCEL_ENV !== "production") return { allowed: false, reason: ordinaryDecision.reason };

  const text = collectText(context.turn?.input);
  const explicitlyAuthorized =
    /\\bexplicitly\\s+authoriz(?:e|es|ed)\\b[\\s\\S]{0,500}\\b(?:task|tasks)\\b/i.test(text) &&
    /\\b(?:create|creation|propose|claim|run|execute)\\b[\\s\\S]{0,120}\\btask\\b|\\btask\\b[\\s\\S]{0,120}\\b(?:create|creation|propose|claim|run|execute)\\b/i.test(text);
  const repositoryOnlyRestriction =
    /\\b(?:repository|repo|files?)\\b[\\s\\S]{0,120}\\b(?:read[\\s-]?only|inspection\\s+only|inspect\\s+only)\\b/i.test(text) ||
    /\\bdo\\s+not\\s+(?:write|modify|change|delete|overwrite)\\b[^.!?\\n]{0,80}\\b(?:files?|repository|repo)\\b/i.test(text) ||
    /\\bonly\\s+(?:inspect|read)\\s+(?:the\\s+)?(?:repository|repo|files?)\\b/i.test(text);

  // An explicit global prohibition still wins over the scoped exception.
  const globalProhibition =
    /\\bno\\s+(?:writes?|writing|mutations?|changes?)\\b|\\bdo\\s+not\\s+(?:write|save|record|persist|create)\\s+anything\\b|\\bwithout\\s+(?:writing|saving|recording|persisting)\\b/i.test(text);

  return explicitlyAuthorized && repositoryOnlyRestriction && !globalProhibition
    ? { allowed: true, reason: "explicit_task_lifecycle_authorization" }
    : { allowed: false, reason: ordinaryDecision.reason };
}

export function canUseTaskLifecycleTools(context: ToolAccessContext): boolean {
  return getTaskLifecycleToolAccessDecision(context).allowed;
}

/**
 * Stateful tools are available only to the verified owner, trusted Vercel
 * service calls, or Eve's one explicitly authorized scheduled work loop.
 * The current turn's explicit read-only request always wins.
 */
export function canUseWriteTools(context: ToolAccessContext): boolean {
  return getTaskClaimToolAccessDecision(context).allowed;
}
