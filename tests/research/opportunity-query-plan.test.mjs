import assert from "node:assert/strict";
import test from "node:test";
import { buildOpportunityResearchQueries } from "../../agent/research/opportunity-query-plan.ts";

test("creates three distinct bounded searches for problem, buyer pain, and alternatives", () => {
  const queries = buildOpportunityResearchQueries({
    researchTopic: "inventory accuracy tools",
    targetBuyer: "independent retailers",
    problemStatement: "Receiving and count discrepancies create stock errors",
  });
  assert.equal(queries.length, 3);
  assert.equal(new Set(queries.map(query => query.toLowerCase())).size, 3);
  assert.ok(queries.every(query => query.length > 0 && query.length <= 300));
  assert.match(queries[0], /Problem impact, causes, and operating costs/);
  assert.match(queries[1], /Buyer complaints, unmet needs, and workarounds/);
  assert.match(queries[2], /Alternatives, competitors, and pricing/);
});

test("rejects missing or oversized research brief fields", () => {
  assert.throws(() => buildOpportunityResearchQueries({
    researchTopic: "",
    targetBuyer: "independent retailers",
    problemStatement: "Receiving errors",
  }), /researchTopic/);
  assert.throws(() => buildOpportunityResearchQueries({
    researchTopic: "inventory",
    targetBuyer: "x".repeat(201),
    problemStatement: "Receiving errors",
  }), /targetBuyer/);
});

test("truncates generated search strings to the provider input limit", () => {
  const queries = buildOpportunityResearchQueries({
    researchTopic: ("inventory " + "topic ".repeat(80)).slice(0, 300),
    targetBuyer: "retailers",
    problemStatement: ("receiving errors " + "problem ".repeat(80)).slice(0, 500),
  });
  assert.ok(queries.every(query => query.length <= 300));
});
