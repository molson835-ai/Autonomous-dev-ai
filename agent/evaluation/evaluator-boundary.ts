export const EVALUATOR_RESULT_SCHEMA_VERSION = 1 as const;

export type EvaluatorAggregateStatus = "passed" | "failed" | "blocked";
export interface EvaluatorAggregateResult {
  schemaVersion: typeof EVALUATOR_RESULT_SCHEMA_VERSION;
  evaluationId: string;
  status: EvaluatorAggregateStatus;
  total: number;
  passed: number;
  failed: number;
  blocked: number;
  recordedAt: string;
  testSetVersion: string;
}

const ALLOWED_KEYS = ["schemaVersion", "evaluationId", "status", "total", "passed", "failed", "blocked", "recordedAt", "testSetVersion"];
const zonedDateTime = (value: unknown): value is string => typeof value === "string" && /(?:Z|[+-](?:0\d|1\d|2[0-3]):[0-5]\d)$/i.test(value) && Number.isFinite(Date.parse(value));

/**
 * Validate the only result shape allowed to cross from a future private evaluator.
 * This contract accepts aggregate counts only; it does not execute or access tests.
 */
export function validateEvaluatorAggregateResult(input: unknown): EvaluatorAggregateResult {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Evaluator result must be an object");
  const prototype = Object.getPrototypeOf(input);
  if (prototype !== Object.prototype && prototype !== null) throw new Error("Evaluator result must be a plain object");
  const ownKeys = Reflect.ownKeys(input);
  const keys = ownKeys.filter((key): key is string => typeof key === "string").sort();
  const allowed = [...ALLOWED_KEYS].sort();
  if (keys.length !== ownKeys.length || keys.length !== allowed.length || keys.some((key, index) => key !== allowed[index])) throw new Error("Evaluator result contains unsupported field or missing required field");
  if (keys.some((key) => { const descriptor = Object.getOwnPropertyDescriptor(input, key); return !descriptor?.enumerable || !("value" in descriptor); })) throw new Error("Evaluator result must contain only enumerable data fields");
  const result = input as Record<string, unknown>;
  if (result.schemaVersion !== EVALUATOR_RESULT_SCHEMA_VERSION) throw new Error("Unsupported evaluator schemaVersion");
  if (typeof result.evaluationId !== "string" || !/^[A-Za-z0-9._:-]{1,120}$/.test(result.evaluationId)) throw new Error("Evaluator evaluationId is invalid");
  if (typeof result.testSetVersion !== "string" || !result.testSetVersion.trim() || result.testSetVersion.length > 120) throw new Error("Evaluator testSetVersion is invalid");
  if (!zonedDateTime(result.recordedAt)) throw new Error("Evaluator recordedAt must include a timezone");
  if (!["passed", "failed", "blocked"].includes(String(result.status))) throw new Error("Evaluator status is invalid");
  for (const key of ["total", "passed", "failed", "blocked"] as const) {
    if (!Number.isSafeInteger(result[key]) || (result[key] as number) < 0) throw new Error(`Evaluator ${key} must be a non-negative integer`);
  }
  const { total, passed, failed, blocked } = result as unknown as Pick<EvaluatorAggregateResult, "total" | "passed" | "failed" | "blocked">;
  if (total < 1 || total > 100_000 || passed + failed + blocked !== total) throw new Error("Evaluator aggregate counts must reconcile to total");
  const expectedStatus = failed > 0 ? "failed" : blocked > 0 ? "blocked" : "passed";
  if (result.status !== expectedStatus) throw new Error("Evaluator status does not match aggregate outcomes");
  return result as unknown as EvaluatorAggregateResult;
}
