import { z } from "zod";

/**
 * Shared research record for opportunities across industries and business models.
 * This schema validates structure only; it does not verify evidence, demand,
 * economics, legal compliance, or the availability of any execution capability.
 */
const nonNegative = z.number().finite().min(0);
const boundedText = (max: number) => z.string().trim().min(1).max(max);

export const opportunityBusinessModels = [
  "software", "ai_automation", "b2b_service", "procurement", "sourcing",
  "brokerage", "lead_generation", "resale_ecommerce", "subscription",
  "digital_product", "content_media", "licensing", "data_research",
  "marketplace", "other",
] as const;

export const opportunityEvidenceStates = [
  "lead", "under_research", "strong_prospect", "test_required", "deprioritized",
] as const;

export const opportunitySourceKinds = [
  "primary", "official", "marketplace", "news", "community", "secondary",
] as const;

export const opportunityObservationSchema = z.object({
  id: boundedText(80),
  claim: boundedText(1200),
  sourceTitle: boundedText(300),
  sourceUrl: z.string().url().max(2000).refine(value => {
    try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; }
    catch { return false; }
  }, "Source URL must be HTTPS and contain no credentials"),
  publisher: boundedText(200),
  sourceKind: z.enum(opportunitySourceKinds),
  publishedAt: z.string().datetime({ offset: true }).optional(),
  accessedAt: z.string().datetime({ offset: true }),
  evidenceStatus: z.enum(["retrieved_unverified", "source_attributed", "corroborated", "contradicted"]),
  corroboratesObservationIds: z.array(boundedText(80)).max(20).default([]),
  notes: z.string().max(1000).default(""),
});

export const opportunityHypothesisSchema = z.object({
  id: boundedText(80),
  statement: boundedText(1200),
  basisObservationIds: z.array(boundedText(80)).max(20),
});

export const opportunityFinancialScenarioSchema = z.object({
  scenario: z.enum(["conservative", "base", "optimistic"]),
  assumptions: z.array(boundedText(500)).max(20),
  expectedMonthlyRevenueUsd: nonNegative,
  expectedMonthlyVariableCostsUsd: nonNegative,
  expectedMonthlyFixedCostsUsd: nonNegative,
  oneTimeStartupCostsUsd: nonNegative,
  expectedMonthlyOwnerHours: nonNegative,
  expectedMonthsToFirstRevenue: nonNegative,
});

export const opportunityRecordSchema = z.object({
  schemaVersion: z.literal(1),
  id: boundedText(100),
  title: boundedText(200),
  summary: boundedText(2000),
  businessModel: z.enum(opportunityBusinessModels),
  industry: boundedText(160),
  targetBuyer: boundedText(300),
  problemStatement: boundedText(1200),
  geography: boundedText(160).optional(),
  stage: z.enum(opportunityEvidenceStates),
  createdAt: z.string().datetime({ offset: true }),
  lastReviewedAt: z.string().datetime({ offset: true }),
  observations: z.array(opportunityObservationSchema).max(50),
  hypotheses: z.array(opportunityHypothesisSchema).max(30),
  unknowns: z.array(boundedText(500)).max(30),
  financialScenarios: z.array(opportunityFinancialScenarioSchema).max(3),
  ownerEffort: z.object({
    setupHours: nonNegative,
    recurringHoursPerWeek: nonNegative,
    requiredOwnerActivities: z.array(boundedText(300)).max(20),
    automationClaims: z.array(boundedText(500)).max(20),
    automationEvidence: z.array(boundedText(500)).max(20),
  }),
  risks: z.array(boundedText(500)).max(30),
  nextResearchSteps: z.array(boundedText(500)).max(20),
  evidenceConfidence: z.enum(["none", "low", "moderate", "high"]),
  confidenceRationale: boundedText(1000),
  externalActions: z.object({
    mayContactProspects: z.literal(false),
    mayPublishOffers: z.literal(false),
    mayAcceptPayments: z.literal(false),
    maySpendMoney: z.literal(false),
    mayMakeCommitments: z.literal(false),
  }),
}).superRefine((record, context) => {
  const observationIds = new Set(record.observations.map(item => item.id));
  if (observationIds.size !== record.observations.length) {
    context.addIssue({ code: "custom", path: ["observations"], message: "Observation IDs must be unique" });
  }
  for (const hypothesis of record.hypotheses) {
    for (const id of hypothesis.basisObservationIds) {
      if (!observationIds.has(id)) context.addIssue({
        code: "custom", path: ["hypotheses"], message: `Hypothesis ${hypothesis.id} references missing observation ${id}`,
      });
    }
  }
  if (record.financialScenarios.length > 0) {
    const scenarios = record.financialScenarios.map(item => item.scenario);
    if (new Set(scenarios).size !== scenarios.length) context.addIssue({
      code: "custom", path: ["financialScenarios"], message: "Financial scenario names must be unique",
    });
  }
});

export type OpportunityRecord = z.infer<typeof opportunityRecordSchema>;
