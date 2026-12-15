/**
 * Deterministic, bounded query planning for the owner-approved research brief.
 * These are search prompts, not claims or evidence. Keep the plan transparent
 * so the owner can inspect exactly what the discovery providers receive.
 */
const MAX_QUERY_LENGTH = 300;

function normalize(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function bounded(prefix: string, subject: string): string {
  const available = MAX_QUERY_LENGTH - prefix.length;
  return prefix + normalize(subject).slice(0, available).trim();
}

export function buildOpportunityResearchQueries(input: {
  researchTopic: string;
  targetBuyer: string;
  problemStatement: string;
}): string[] {
  const topic = normalize(input.researchTopic);
  const buyer = normalize(input.targetBuyer);
  const problem = normalize(input.problemStatement);
  for (const [field, value, max] of [
    ["researchTopic", topic, 300],
    ["targetBuyer", buyer, 200],
    ["problemStatement", problem, 500],
  ] as const) {
    if (!value || value.length > max) throw new Error(field + " must contain 1 to " + max + " characters");
  }

  return [
    bounded("Problem impact, causes, and operating costs: ", problem),
    bounded("Buyer complaints, unmet needs, and workarounds: ", buyer + " — " + topic),
    bounded("Alternatives, competitors, and pricing: ", topic + " — " + buyer),
  ];
}
