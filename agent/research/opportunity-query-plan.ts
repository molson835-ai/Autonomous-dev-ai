/**
 * Deterministic, bounded query planning for the owner-approved research brief.
 * These are search prompts, not claims or evidence. Keep the plan transparent
 * so the owner can inspect exactly what the discovery providers receive.
 */
const MAX_QUERY_LENGTH = 300;

function normalize(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function bounded(value: string): string {
  return normalize(value).slice(0, MAX_QUERY_LENGTH).trim();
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

  const candidates = [
    bounded(problem + " causes costs operational impact"),
    bounded(buyer + " complaints unmet needs workarounds " + topic),
    bounded(topic + " alternatives competitors pricing " + buyer),
  ];
  const distinct = [...new Map(candidates.map(query => [query.toLowerCase(), query])).values()];
  if (distinct.length !== 3) {
    const fallback = bounded("market demand buyer problems alternatives " + topic);
    if (!distinct.some(query => query.toLowerCase() === fallback.toLowerCase())) distinct.push(fallback);
  }
  return distinct.slice(0, 3);
}
