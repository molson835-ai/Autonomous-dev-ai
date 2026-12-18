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
 * A read-only repository inspection may still need a narrowly authorized
 * task lifecycle to create and run one test. This exception is deliberately
 * limited to the verified owner, one test task, the active eBay project path,
 * and the task lifecycle tools; it never exposes general write tools.
 */
export function hasExplicitSingleTestTaskLifecycleAuthorization(input: unknown): boolean {
  const text = collectText(input);
  // Accept natural owner phrasing ("I explicitly authorize exactly ONE new
  // production test task") without requiring the verb "authorized" or a
  // rigid ordering of claim/checkpoint words. Scope and one-task limits remain exact.
  const authorizesOneTestTask =
    /\b(?:i\s+)?(?:explicitly\s+)?(?:authorize|authorise|authorized|authorised|approve|approved)\b[\s\S]{0,180}\bexactly\s+one\b[\s\S]{0,100}(?:\bnew\s+)?\b(?:production\s+)?test\s+task\b/i.test(text);
  const authorizesLifecycle =
    /\b(?:task\s+)?lifecycle\b/i.test(text) &&
    /\b(?:claim|checkpoint|transition)\b/i.test(text);
  const exactTestScope =
    /\btask[_\s-]*type\b[^.!?\n]{0,40}[:\s"]*testing\b/i.test(text) &&
    /\bproducts\/ebay-inventory-audit\//i.test(text) &&
    /\bebay-inventory-audit-development\b/i.test(text);
  return authorizesOneTestTask && authorizesLifecycle && exactTestScope;
}

/**
 * Task lifecycle tools may be exposed for one explicitly authorized test
 * without exposing unrelated stateful tools during a read-only inspection.
 */
export function canUseTaskLifecycleTools(context: ToolAccessContext): boolean {
  if (canUseWriteTools(context)) return true;
  if (env.VERCEL_ENV !== "production") return false;
  const principal = context.session.auth?.current;
  const ownerId = env.OWNER_GITHUB_ID;
  const verifiedOwner = principal?.authenticator === "github-owner" &&
    principal.principalType === "user" && !!ownerId && principal.principalId === ownerId;
  return verifiedOwner && hasExplicitSingleTestTaskLifecycleAuthorization(context.turn?.input);
}

/**
 * Stateful tools are available only to the verified owner, trusted Vercel
 * service calls, or Eve's one explicitly authorized scheduled work loop.
 * The current turn's explicit read-only request always wins.
 */
export function canUseWriteTools(context: ToolAccessContext): boolean {
  return getTaskClaimToolAccessDecision(context).allowed;
}

/**
 * Direct creative artifact generation is available only in a verified owner's
 * production chat. It deliberately excludes scheduled workers and service
 * principals so a simple owner request never becomes background task work.
 */
export function canUseOwnerCreativeTools(context: ToolAccessContext): boolean {
  if (isExplicitReadOnlyTurn(context.turn?.input) || env.VERCEL_ENV !== "production") return false;
  const principal = context.session.auth?.current;
  const ownerId = env.OWNER_GITHUB_ID;
  return principal?.authenticator === "github-owner" && principal.principalType === "user" &&
    !!ownerId && principal.principalId === ownerId;
}


/**
 * Permit one explicitly requested task proposal for the exact digital-product
 * goal/path. This exception grants proposal creation only.
 */
export function hasExplicitSingleTestTaskProposalAuthorization(input: unknown): boolean {
  const text = collectText(input);
  const oneProposal =
    /\b(?:create|propose)\b[\s\S]{0,100}\bexactly\s+one\b[\s\S]{0,100}\b(?:new\s+)?(?:test\s+)?task\s+proposal\b/i.test(text) ||
    /\bexactly\s+one\b[\s\S]{0,100}\b(?:new\s+)?test\s+task\s+proposal\b/i.test(text) ||
    /\bcreate\s+a\s+new\b[\s\S]{0,100}\btask\s+proposal\b/i.test(text);
  const testing = /\btask[_\s-]*type\b[^.!?\n]{0,40}[:\s"]*testing\b/i.test(text);
  const exactGoalAndPath = text.includes("eve-digital-product-pipeline") &&
    text.includes("products/digital-products/");
  return oneProposal && testing && exactGoalAndPath;
}

export function canUseTaskProposalTools(context: ToolAccessContext): boolean {
  if (canUseWriteTools(context)) return true;
  if (env.VERCEL_ENV !== "production") return false;
  const principal = context.session.auth?.current;
  const ownerId = env.OWNER_GITHUB_ID;
  const verifiedOwner = principal?.authenticator === "github-owner" &&
    principal.principalType === "user" && !!ownerId && principal.principalId === ownerId;
  return verifiedOwner && hasExplicitSingleTestTaskProposalAuthorization(context.turn?.input);
}
