const BLS_API_URL = "https://api.bls.gov/publicAPI/v1/timeseries/data/";
const USASPENDING_API_URL = "https://api.usaspending.gov/api/v2/search/spending_by_award/";
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_RESPONSE_BYTES = 1_000_000;
const MAX_BLS_SERIES = 25;
const MAX_USASPENDING_ROWS = 10;

export interface PublicDataSourceResult<T> {
  source: "bls" | "usaspending";
  sourceUrl: string;
  accessedAt: string;
  evidenceState: "official_data_retrieved_uninterpreted";
  resultCount: number;
  data: T;
  limitations: string[];
}

export interface BlsObservation {
  year: string;
  period: string;
  periodName: string;
  value: string;
  footnotes: Array<{ code?: string; text?: string }>;
}
export interface BlsSeries {
  seriesId: string;
  data: BlsObservation[];
}
export interface UsaspendingAward {
  awardId: string;
  recipientName: string;
  startDate: string;
  endDate: string;
  awardAmount: number | null;
  awardingAgency: string;
  awardType: string;
  description: string;
}
export interface PublicDataDependencies {
  fetch?: typeof fetch;
  now?: () => string;
}

function validateYearRange(startYear: number, endYear: number, maxYears: number): void {
  const currentYear = new Date().getUTCFullYear();
  if (!Number.isInteger(startYear) || !Number.isInteger(endYear) ||
      startYear < 1900 || endYear > currentYear || startYear > endYear ||
      endYear - startYear >= maxYears) {
    throw new Error("Year range must be valid and no longer than " + maxYears + " calendar years");
  }
}

async function readJsonBounded(response: Response): Promise<unknown> {
  const contentLength = Number(response.headers.get("content-length") || 0);
  if (contentLength > MAX_RESPONSE_BYTES) throw new Error("Public data response exceeded the one-megabyte limit");
  const text = await response.text();
  if (new TextEncoder().encode(text).byteLength > MAX_RESPONSE_BYTES) {
    throw new Error("Public data response exceeded the one-megabyte limit");
  }
  try { return JSON.parse(text); }
  catch { throw new Error("Public data source returned invalid JSON"); }
}

async function postJson(url: string, body: unknown, fetchImpl: typeof fetch): Promise<unknown> {
  const response = await fetchImpl(url, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    try { await response.body?.cancel(); } catch { /* Preserve the HTTP failure. */ }
    if (response.status === 429) throw new Error("Public data source rate limit reached; stop and retry only after its published limit resets");
    throw new Error("Public data source returned HTTP " + response.status);
  }
  return readJsonBounded(response);
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}
function stringValue(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

/**
 * BLS Public Data API v1, unauthenticated tier.
 * One invocation makes exactly one POST. BLS limits unregistered callers to
 * 25 queries/day, 25 series/query, and 10 years/query. No retry or fallback.
 */
export async function fetchBlsSeries(
  input: { seriesIds: string[]; startYear: number; endYear: number },
  dependencies: PublicDataDependencies = {},
): Promise<PublicDataSourceResult<BlsSeries[]>> {
  if (!Array.isArray(input.seriesIds) || input.seriesIds.length < 1 || input.seriesIds.length > MAX_BLS_SERIES) {
    throw new Error("BLS seriesIds must contain 1 to 25 series IDs");
  }
  const seriesIds = input.seriesIds.map(id => {
    if (typeof id !== "string" || !/^[A-Z0-9]{1,40}$/.test(id)) throw new Error("BLS series IDs must use uppercase letters and digits only");
    return id;
  });
  if (new Set(seriesIds).size !== seriesIds.length) throw new Error("BLS series IDs must be unique");
  validateYearRange(input.startYear, input.endYear, 10);
  const fetchImpl = dependencies.fetch ?? fetch;
  const payload = record(await postJson(BLS_API_URL, {
    seriesid: seriesIds,
    startyear: String(input.startYear),
    endyear: String(input.endYear),
  }, fetchImpl));
  if (payload.status !== "REQUEST_SUCCEEDED") {
    const message = Array.isArray(payload.message) ? payload.message.map(stringValue).join("; ") : "BLS request did not succeed";
    throw new Error(message.slice(0, 240));
  }
  const results = record(payload.Results);
  const rawSeries = Array.isArray(results.series) ? results.series : [];
  const data: BlsSeries[] = rawSeries.slice(0, MAX_BLS_SERIES).map(item => {
    const series = record(item);
    const observations = Array.isArray(series.data) ? series.data : [];
    return {
      seriesId: stringValue(series.seriesID),
      data: observations.slice(0, 2_000).map(value => {
        const observation = record(value);
        const footnotes = Array.isArray(observation.footnotes) ? observation.footnotes : [];
        return {
          year: stringValue(observation.year),
          period: stringValue(observation.period),
          periodName: stringValue(observation.periodName),
          value: stringValue(observation.value),
          footnotes: footnotes.slice(0, 10).map(note => {
            const footnote = record(note);
            return { code: stringValue(footnote.code), text: stringValue(footnote.text) };
          }),
        };
      }),
    };
  });
  return {
    source: "bls",
    sourceUrl: BLS_API_URL,
    accessedAt: (dependencies.now ?? (() => new Date().toISOString()))(),
    evidenceState: "official_data_retrieved_uninterpreted",
    resultCount: data.reduce((count, series) => count + series.data.length, 0),
    data,
    limitations: [
      "BLS unregistered API v1 permits up to 25 queries per day, 25 series per query, and 10 years per query; this adapter makes one request and does not retry.",
      "The BLS v1 response contains observations and footnotes but not series metadata; series IDs must be supplied by the caller and interpreted separately.",
      "A wage, employment, or price series is context, not proof of demand, willingness to pay, obtainable revenue, or profit for a proposed business.",
      "A shared public IP or proxy may cause other users' requests to count toward the same daily limit; stop on HTTP 429.",
    ],
  };
}

function validIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/**
 * USAspending v2 public award search. It requires no authorization according
 * to the official endpoint index. Results are bounded to ten rows and a
 * caller-supplied date range; they are historical government awards, not
 * private-sector market size or evidence of future demand.
 */
export async function fetchUsaspendingAwards(
  input: { startDate: string; endDate: string; naicsCodes?: string[]; awardTypeCodes?: string[] },
  dependencies: PublicDataDependencies = {},
): Promise<PublicDataSourceResult<UsaspendingAward[]>> {
  if (!validIsoDate(input.startDate) || !validIsoDate(input.endDate) || input.startDate > input.endDate) {
    throw new Error("USAspending requires valid startDate and endDate in YYYY-MM-DD order");
  }
  const rangeDays = (Date.parse(input.endDate + "T00:00:00Z") - Date.parse(input.startDate + "T00:00:00Z")) / 86_400_000;
  if (rangeDays > 366) throw new Error("USAspending date range must not exceed 366 days");
  const naicsCodes = input.naicsCodes ?? [];
  if (!Array.isArray(naicsCodes) || naicsCodes.length > 10 || naicsCodes.some(code => !/^\d{2,6}$/.test(code))) {
    throw new Error("USAspending NAICS codes must contain at most ten 2-to-6 digit codes");
  }
  const awardTypeCodes = input.awardTypeCodes ?? ["A", "B", "C", "D"];
  const allowedAwardTypes = new Set(["A", "B", "C", "D", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12", "13", "14", "15", "16"]);
  if (!Array.isArray(awardTypeCodes) || awardTypeCodes.length < 1 || awardTypeCodes.length > 10 ||
      awardTypeCodes.some(code => !allowedAwardTypes.has(code))) {
    throw new Error("USAspending awardTypeCodes contain an unsupported code");
  }
  const filters: Record<string, unknown> = {
    time_period: [{ start_date: input.startDate, end_date: input.endDate }],
    award_type_codes: awardTypeCodes,
  };
  if (naicsCodes.length) filters.naics_codes = naicsCodes;
  const payload = record(await postJson(USASPENDING_API_URL, {
    filters,
    fields: [
      "Award ID", "Recipient Name", "Start Date", "End Date", "Award Amount",
      "Awarding Agency", "Award Type", "Description",
    ],
    page: 1,
    limit: MAX_USASPENDING_ROWS,
    sort: "Award Amount",
    order: "desc",
  }, dependencies.fetch ?? fetch));
  const rawResults = Array.isArray(payload.results) ? payload.results : [];
  const data: UsaspendingAward[] = rawResults.slice(0, MAX_USASPENDING_ROWS).map(item => {
    const award = record(item);
    const amount = Number(award["Award Amount"]);
    return {
      awardId: stringValue(award["Award ID"]),
      recipientName: stringValue(award["Recipient Name"]),
      startDate: stringValue(award["Start Date"]),
      endDate: stringValue(award["End Date"]),
      awardAmount: Number.isFinite(amount) ? amount : null,
      awardingAgency: stringValue(award["Awarding Agency"]),
      awardType: stringValue(award["Award Type"]),
      description: stringValue(award.Description).slice(0, 1_000),
    };
  });
  return {
    source: "usaspending",
    sourceUrl: USASPENDING_API_URL,
    accessedAt: (dependencies.now ?? (() => new Date().toISOString()))(),
    evidenceState: "official_data_retrieved_uninterpreted",
    resultCount: data.length,
    data,
    limitations: [
      "The official USAspending endpoint index states that API endpoints do not require authorization; this adapter uses the v2 award search endpoint only.",
      "The response is capped at ten awards for one bounded date range; this is not an exhaustive export or market census.",
      "Federal award obligations and recipients are historical public-sector procurement data, not proof of private-sector demand or likely future awards.",
      "Award amounts are contract/award values and must not be treated as vendor profit, cash received, margins, or available revenue.",
      "No bulk download, award detail crawl, subaward crawl, retry, or alternate provider is used.",
    ],
  };
}
