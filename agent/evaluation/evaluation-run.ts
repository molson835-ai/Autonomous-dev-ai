import { buildBenchmarkReport, type BenchmarkReport, type BenchmarkSnapshot } from "./capability-benchmark.ts";

export const EVALUATION_RUN_SCHEMA_VERSION = 1 as const;

export interface EvaluationRunMetadata {
  provider: string;
  model: string;
  promptVersion: string;
  codeRevision: string;
  testSetVersion: string;
}

export interface EvaluationRun {
  schemaVersion: typeof EVALUATION_RUN_SCHEMA_VERSION;
  runId: string;
  recordedAt: string;
  metadata: EvaluationRunMetadata;
  snapshot: BenchmarkSnapshot;
}

const RUN_KEYS = ["schemaVersion", "runId", "recordedAt", "metadata", "snapshot"];
const METADATA_KEYS = ["provider", "model", "promptVersion", "codeRevision", "testSetVersion"];
const boundedText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= 120;
const zonedDateTime = (value: unknown): value is string => typeof value === "string" && /(?:Z|[+-](?:0\d|1\d|2[0-3]):[0-5]\d)$/i.test(value) && Number.isFinite(Date.parse(value));
const exactKeys = (value: object, expected: string[]) => {
  const actual = Object.keys(value).sort();
  return actual.length === expected.length && actual.every((key, index) => key === [...expected].sort()[index]);
};

/** Validate a reproducible evaluation record before it is stored or compared. */
export function validateEvaluationRun(input: EvaluationRun): EvaluationRun {
  if (!input || typeof input !== "object" || Array.isArray(input) || !exactKeys(input, RUN_KEYS)) throw new Error("Evaluation run has unsupported or missing fields");
  if (input.schemaVersion !== EVALUATION_RUN_SCHEMA_VERSION) throw new Error("Unsupported evaluation schemaVersion");
  if (!boundedText(input.runId)) throw new Error("Evaluation runId is required and bounded");
  if (!zonedDateTime(input.recordedAt)) throw new Error("Evaluation recordedAt must include a timezone");
  const metadata = input.metadata;
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata) || !exactKeys(metadata, METADATA_KEYS)) throw new Error("Evaluation metadata has unsupported or missing fields");
  for (const key of ["provider", "model", "promptVersion", "testSetVersion"] as const) {
    if (!boundedText(metadata[key])) throw new Error(`Evaluation metadata.${key} is required and bounded`);
  }
  if (typeof metadata.codeRevision !== "string" || !/^[a-f0-9]{7,64}$/i.test(metadata.codeRevision)) throw new Error("Evaluation metadata.codeRevision must be a 7 to 64 character hexadecimal revision");
  if (!input.snapshot || input.snapshot.runId !== input.runId || input.snapshot.recordedAt !== input.recordedAt) throw new Error("Evaluation envelope and snapshot runId/recordedAt must match");
  buildBenchmarkReport(input.snapshot);
  return input;
}

/** Compare only runs produced against the same versioned test set and case inventory. */
export function compareEvaluationRuns(current: EvaluationRun, baseline: EvaluationRun): BenchmarkReport {
  validateEvaluationRun(current);
  validateEvaluationRun(baseline);
  if (current.schemaVersion !== baseline.schemaVersion) throw new Error("Evaluation schemaVersion mismatch");
  if (current.metadata.testSetVersion !== baseline.metadata.testSetVersion) throw new Error("Evaluation testSetVersion mismatch");
  if (Date.parse(baseline.recordedAt) >= Date.parse(current.recordedAt)) throw new Error("Evaluation baseline must precede current run");
  const identity = (run: EvaluationRun) => new Map(run.snapshot.cases.map((item) => [item.id, item.dimension]));
  const currentCases = identity(current);
  const baselineCases = identity(baseline);
  if (currentCases.size !== baselineCases.size || [...currentCases].some(([id, dimension]) => baselineCases.get(id) !== dimension)) {
    throw new Error("Evaluation case IDs and dimensions must match before comparison");
  }
  return buildBenchmarkReport(current.snapshot, baseline.snapshot);
}
