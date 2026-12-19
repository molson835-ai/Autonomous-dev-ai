import { defineTool } from "eve/tools";
import { z } from "zod";
import { fetchBlsSeries, fetchUsaspendingAwards } from "../research/public-data-sources.ts";

const blsInput = z.object({
  source: z.literal("bls"),
  seriesIds: z.array(z.string().regex(/^[A-Z0-9]{1,40}$/)).min(1).max(25),
  startYear: z.number().int().min(1900),
  endYear: z.number().int().min(1900),
}).strict();
const usaspendingInput = z.object({
  source: z.literal("usaspending"),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  naicsCodes: z.array(z.string().regex(/^\d{2,6}$/)).max(10).optional(),
  awardTypeCodes: z.array(z.string().min(1).max(2)).min(1).max(10).optional(),
}).strict();

export default defineTool({
  deferred: true,
  description: "Retrieve bounded public economic and procurement data from the official BLS unregistered Public Data API v1 or USAspending API v2. BLS is limited to 25 queries/day, 25 series/query, and 10 years/query; this tool makes one request and never retries. USAspending results are capped at ten historic federal awards for a date range of at most 366 days. Returns raw observations/award records with source and access time; it does not infer demand, market size, revenue, or profit. No credentials, keys, paid services, persistent writes, crawling, outreach, publication, spending, or purchases.",
  inputSchema: z.discriminatedUnion("source", [blsInput, usaspendingInput]),
  async execute(input) {
    if (input.source === "bls") return fetchBlsSeries(input);
    return fetchUsaspendingAwards(input);
  },
});
