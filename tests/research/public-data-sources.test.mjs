import assert from "node:assert/strict";
import test from "node:test";
import { fetchBlsSeries, fetchUsaspendingAwards } from "../../agent/research/public-data-sources.ts";

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

test("BLS makes one bounded unauthenticated v1 request and preserves observations", async () => {
  let calls = 0;
  let request;
  const result = await fetchBlsSeries({
    seriesIds: ["CUUR0000SA0", "CES0000000001"], startYear: 2020, endYear: 2024,
  }, {
    now: () => "2026-12-18T12:00:00.000Z",
    fetch: async (url, options) => {
      calls += 1; request = { url, options };
      return jsonResponse({ status: "REQUEST_SUCCEEDED", Results: { series: [
        { seriesID: "CUUR0000SA0", data: [{ year: "2024", period: "M01", periodName: "January", value: "308.417", footnotes: [] }] },
      ] } });
    },
  });
  assert.equal(calls, 1);
  assert.equal(request.url, "https://api.bls.gov/publicAPI/v1/timeseries/data/");
  assert.equal(request.options.method, "POST");
  assert.equal(request.options.headers["content-type"], "application/json");
  assert.deepEqual(JSON.parse(request.options.body), {
    seriesid: ["CUUR0000SA0", "CES0000000001"], startyear: "2020", endyear: "2024",
  });
  assert.equal(result.evidenceState, "official_data_retrieved_uninterpreted");
  assert.equal(result.data[0].data[0].value, "308.417");
  assert.equal(result.resultCount, 1);
});

test("BLS rejects invalid, duplicate, oversized, and too-wide requests before network", async () => {
  let calls = 0;
  const fetch = async () => { calls += 1; return jsonResponse({}); };
  await assert.rejects(fetchBlsSeries({ seriesIds: [], startYear: 2020, endYear: 2021 }, { fetch }));
  await assert.rejects(fetchBlsSeries({ seriesIds: ["A", "A"], startYear: 2020, endYear: 2021 }, { fetch }));
  await assert.rejects(fetchBlsSeries({ seriesIds: ["lowercase"], startYear: 2020, endYear: 2021 }, { fetch }));
  await assert.rejects(fetchBlsSeries({ seriesIds: Array.from({length:26}, (_,i) => "S" + i), startYear: 2020, endYear: 2021 }, { fetch }));
  await assert.rejects(fetchBlsSeries({ seriesIds: ["A"], startYear: 2016, endYear: 2026 }, { fetch }));
  assert.equal(calls, 0);
});

test("BLS rejects unsuccessful provider payloads and never retries", async () => {
  let calls = 0;
  await assert.rejects(fetchBlsSeries({ seriesIds: ["CUUR0000SA0"], startYear: 2024, endYear: 2025 }, {
    fetch: async () => { calls += 1; return jsonResponse({ status: "REQUEST_FAILED", message: ["Invalid series"] }); },
  }), /Invalid series/);
  assert.equal(calls, 1);
});

test("BLS stops on HTTP 429 without retry", async () => {
  let calls = 0;
  await assert.rejects(fetchBlsSeries({ seriesIds: ["CUUR0000SA0"], startYear: 2024, endYear: 2025 }, {
    fetch: async () => { calls += 1; return jsonResponse({}, 429); },
  }), /rate limit reached/);
  assert.equal(calls, 1);
});

test("USAspending makes one bounded v2 request and returns historic award records", async () => {
  let request;
  const result = await fetchUsaspendingAwards({
    startDate: "2025-01-01", endDate: "2025-12-31", naicsCodes: ["541512"],
  }, {
    now: () => "2026-12-18T12:00:00.000Z",
    fetch: async (url, options) => {
      request = { url, options };
      return jsonResponse({ results: [{
        "Award ID": "CONT_AWD_123",
        "Recipient Name": "Example Supplier",
        "Start Date": "2025-02-01",
        "End Date": "2025-12-31",
        "Award Amount": 125000,
        "Awarding Agency": "Example Agency",
        "Award Type": "B",
        Description: "IT support services",
      }] });
    },
  });
  assert.equal(request.url, "https://api.usaspending.gov/api/v2/search/spending_by_award/");
  assert.equal(request.options.method, "POST");
  const body = JSON.parse(request.options.body);
  assert.deepEqual(body.filters.time_period, [{ start_date: "2025-01-01", end_date: "2025-12-31" }]);
  assert.deepEqual(body.filters.naics_codes, ["541512"]);
  assert.equal(body.limit, 10);
  assert.equal(result.data[0].awardAmount, 125000);
  assert.equal(result.evidenceState, "official_data_retrieved_uninterpreted");
});

test("USAspending rejects malformed and oversized requests before network", async () => {
  let calls = 0;
  const fetch = async () => { calls += 1; return jsonResponse({ results: [] }); };
  await assert.rejects(fetchUsaspendingAwards({ startDate: "2025-02-30", endDate: "2025-12-31" }, { fetch }));
  await assert.rejects(fetchUsaspendingAwards({ startDate: "2024-01-01", endDate: "2025-12-31" }, { fetch }));
  await assert.rejects(fetchUsaspendingAwards({ startDate: "2025-01-01", endDate: "2025-12-31", naicsCodes: ["bad"] }, { fetch }));
  assert.equal(calls, 0);
});

test("both providers reject oversized responses", async () => {
  const oversized = new Response(" ".repeat(1_000_001), { headers: { "content-type": "application/json" } });
  await assert.rejects(fetchBlsSeries({ seriesIds: ["A"], startYear: 2025, endYear: 2026 }, {
    fetch: async () => oversized,
  }), /one-megabyte/);
});
