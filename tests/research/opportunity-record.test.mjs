import assert from "node:assert/strict";
import test from "node:test";
import { opportunityRecordSchema } from "../../agent/research/opportunity-record.ts";

const base = {
  schemaVersion: 1,
  id: "opp-001",
  title: "Specialized procurement research service",
  summary: "Investigate whether small suppliers need help finding relevant public procurement notices.",
  businessModel: "b2b_service",
  industry: "Professional services",
  targetBuyer: "Small suppliers",
  problemStatement: "Relevant public procurement opportunities may be difficult to identify and qualify.",
  stage: "under_research",
  createdAt: "2026-12-18T12:00:00Z",
  lastReviewedAt: "2026-12-18T12:00:00Z",
  observations: [{
    id: "obs-1",
    claim: "An official public portal provides searchable contract opportunity notices.",
    sourceTitle: "Public procurement portal",
    sourceUrl: "https://sam.gov/",
    publisher: "U.S. General Services Administration",
    sourceKind: "official",
    accessedAt: "2026-12-18T12:00:00Z",
    evidenceStatus: "source_attributed",
    corroboratesObservationIds: [],
    notes: "The existence of notices does not establish willingness to pay for assistance.",
  }],
  hypotheses: [{ id: "hyp-1", statement: "Some suppliers may value a filtered research workflow.", basisObservationIds: ["obs-1"] }],
  unknowns: ["How many suppliers experience this problem?", "Would they pay for a solution?"],
  financialScenarios: [{
    scenario: "conservative",
    assumptions: ["Illustrative only; no demand or conversion evidence."],
    expectedMonthlyRevenueUsd: 0,
    expectedMonthlyVariableCostsUsd: 0,
    expectedMonthlyFixedCostsUsd: 0,
    oneTimeStartupCostsUsd: 0,
    expectedMonthlyOwnerHours: 4,
    expectedMonthsToFirstRevenue: 6,
  }],
  ownerEffort: {
    setupHours: 8,
    recurringHoursPerWeek: 2,
    requiredOwnerActivities: ["Review research"],
    automationClaims: ["Public notice discovery may be partially automated."],
    automationEvidence: ["No end-to-end benchmark has been run."],
  },
  risks: ["Public notice availability does not prove commercial demand."],
  nextResearchSteps: ["Interview no one; first establish demand evidence from public sources."],
  evidenceConfidence: "low",
  confidenceRationale: "One source supports the existence of the public data, not buyer demand.",
  externalActions: {
    mayContactProspects: false,
    mayPublishOffers: false,
    mayAcceptPayments: false,
    maySpendMoney: false,
    mayMakeCommitments: false,
  },
};

test("accepts a bounded opportunity record without treating an observation as proof of demand", () => {
  const parsed = opportunityRecordSchema.parse(base);
  assert.equal(parsed.businessModel, "b2b_service");
  assert.equal(parsed.observations[0].evidenceStatus, "source_attributed");
  assert.equal(parsed.externalActions.maySpendMoney, false);
});

test("supports multiple business models and multiple economic scenarios", () => {
  const parsed = opportunityRecordSchema.parse({
    ...base,
    businessModel: "software",
    financialScenarios: ["conservative", "base", "optimistic"].map(scenario => ({
      ...base.financialScenarios[0], scenario,
    })),
  });
  assert.equal(parsed.financialScenarios.length, 3);
});

test("rejects non-HTTPS sources and any attempt to authorize external actions", () => {
  assert.equal(opportunityRecordSchema.safeParse({
    ...base, observations: [{ ...base.observations[0], sourceUrl: "http://example.com" }],
  }).success, false);
  assert.equal(opportunityRecordSchema.safeParse({
    ...base, externalActions: { ...base.externalActions, mayContactProspects: true },
  }).success, false);
});

test("rejects hypotheses referencing observations that do not exist", () => {
  const result = opportunityRecordSchema.safeParse({
    ...base, hypotheses: [{ ...base.hypotheses[0], basisObservationIds: ["missing"] }],
  });
  assert.equal(result.success, false);
});

test("rejects duplicate observation IDs and duplicate financial scenarios", () => {
  assert.equal(opportunityRecordSchema.safeParse({
    ...base, observations: [base.observations[0], base.observations[0]],
  }).success, false);
  assert.equal(opportunityRecordSchema.safeParse({
    ...base, financialScenarios: [base.financialScenarios[0], base.financialScenarios[0]],
  }).success, false);
});

test("rejects negative financial estimates and malformed dates", () => {
  assert.equal(opportunityRecordSchema.safeParse({
    ...base, financialScenarios: [{ ...base.financialScenarios[0], expectedMonthlyRevenueUsd: -1 }],
  }).success, false);
  assert.equal(opportunityRecordSchema.safeParse({
    ...base, createdAt: "not-a-date",
  }).success, false);
});
