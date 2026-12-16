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
      if (/\b(?:create|widen|modify|change|delete|approve)\b[^.!?\n]{0,100}\b(?:goals?|scopes?|accounts?)\b/i.test(sentence)) {
        return false;
      }
      const scopedExistingRecordProtection =
        /\b(?:modify|change|delete|overwrite|approve)\b[^.!?\n]{0,100}\bexisting\b/i.test(sentence) &&
        !/\b(?:write|save|record|create|persist)\b/i.test(sentence);
      return !scopedExistingRecordProtection;
    });
}

export function isScheduledOwnerWorkLoop(context: ToolAccessContext): boolean {
  const principal = context.session.auth?.current;
  return context.session.schedule?.definition === "owner-approved-work-loop" &&
    principal?.authenticator === "app" &&
    principal.principalId === "eve:app" &&
    principal.principalType === "runtime";
}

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
  if (isScheduledOwnerWorkLoop(context)) {
    return { allowed: true, reason: "scheduled_owner_work_loop" };
  }
  return { allowed: false, reason: "unauthorized_principal" };
}

/**
 * Permit the verified owner to expose only task-lifecycle tools for exactly
 * one explicitly authorized testing task in one of the two exact active
 * project goal/path pairs. This does not expose general write tools.
 */
export function hasExplicitSingleTestTaskLifecycleAuthorization(input: unknown): boolean {
  const text = collectText(input);
  const authorizesOneTestTask =
    /\b(?:i\s+)?(?:explicitly\s+)?(?:authorize|authorise|authorized|authorised|approve|approved)\b[\s\S]{0,180}\bexactly\s+one\b[\s\S]{0,100}(?:\bnew\s+)?\b(?:production\s+)?test\s+task\b/i.test(text);
  const authorizesLifecycle =
    /\b(?:task\s+)?lifecycle\b/i.test(text) &&
    /\b(?:claim|checkpoint|transition)\b/i.test(text);
  const exactTestingType =
    /\btask[_\s-]*type\b[^.!?\n]{0,40}[:\s"]*testing\b/i.test(text);
  const exactActiveGoalAndPath = [
    ["ebay-inventory-audit-development", "products/ebay-inventory-audit/"],
    ["eve-digital-product-pipeline", "products/digital-products/"],
  ].some(([goalId, projectPath]) =>
    text.includes(goalId) && text.includes(projectPath)
  );
  return authorizesOneTestTask && authorizesLifecycle && exactTestingType && exactActiveGoalAndPath;
}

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
 * Proposal-only exception for a verified owner creating exactly one test
 * proposal in an exact active goal/path. It deliberately does not expose
 * claim, heartbeat, transition, or other stateful lifecycle tools.
 */
export function hasExplicitSingleTestTaskProposalAuthorization(input: unknown): boolean {
  const text = collectText(input);
  const oneProposal =
    /\\b(?:create|propose)\\b[\\s\\S]{0,100}\\bexactly\\s+one\\b[\\s\\S]{0,100}\\b(?:new\\s+)?(?:test\\s+)?task\\s+proposal\\b/i.test(text) ||
    /\\bexactly\\s+one\\b[\\s\\S]{0,100}\\b(?:new\\s+)?test\\s+task\\s+proposal\\b/i.test(text);
  const testing = /\\btask[_\\s-]*type\\b[^.!?\\n]{0,40}[:\\s"]*testing\\b/i.test(text);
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

export function canUseWriteTools(context: ToolAccessContext): boolean {
  return getTaskClaimToolAccessDecision(context).allowed;
}
