import assert from "node:assert/strict";
import test from "node:test";
import {
  extractPageText,
  fetchResearchSources,
  PUBLIC_RESEARCH_HOSTS,
  validateResearchUrl,
} from "../../agent/research/sources.ts";

function response(body, { status = 200, contentType = "text/html; charset=utf-8", headers = {} } = {}) {
  return new Response(body, {
    status,
    headers: { "content-type": contentType, ...headers },
  });
}

test("accepts only exact approved HTTPS documentation hosts", () => {
  assert.equal(validateResearchUrl("https://developer.mozilla.org/en-US/docs/Web/JavaScript").hostname, "developer.mozilla.org");
  for (const url of [
    "http://developer.mozilla.org/docs",
    "https://evil.example/developer.mozilla.org",
    "https://developer.mozilla.org.evil.example/docs",
    "https://user:pass@developer.mozilla.org/docs",
    "https://developer.mozilla.org:8443/docs",
    "file:///etc/passwd",
  ]) assert.throws(() => validateResearchUrl(url));
});

test("extracts readable HTML while dropping script and navigation content", () => {
  const result = extractPageText(
    "<html><title>Docs &amp; Guide</title><nav>menu</nav><script>ignore me</script><main>Hello&nbsp;world</main></html>",
    "text/html",
  );
  assert.equal(result.title, "Docs & Guide");
  assert.equal(result.text, "Hello world");
  assert.doesNotMatch(result.text, /ignore me|menu/);
});

test("fetches a permitted source and returns a bounded citation excerpt", async () => {
  const results = await fetchResearchSources(
    ["https://developer.mozilla.org/en-US/docs/Web/JavaScript"],
    "JavaScript reference",
    async () => response("<title>JavaScript</title><main>Reference text</main>"),
  );
  assert.equal(results[0].status, 200);
  assert.equal(results[0].title, "JavaScript");
  assert.equal(results[0].url, "https://developer.mozilla.org/en-US/docs/Web/JavaScript");
  assert.match(results[0].excerpt, /Reference text/);
});

test("rejects redirects to hosts outside the allowlist", async () => {
  const results = await fetchResearchSources(
    ["https://developer.mozilla.org/start"],
    "redirect behavior",
    async () => response("", { status: 302, headers: { location: "https://evil.example/steal" } }),
  );
  assert.match(results[0].error, /allowlist/);
});

test("revalidates allowed redirects and returns the final URL", async () => {
  let calls = 0;
  const results = await fetchResearchSources(
    ["https://developer.mozilla.org/start"],
    "redirect behavior",
    async () => {
      calls += 1;
      return calls === 1
        ? response("", { status: 301, headers: { location: "/final" } })
        : response("<title>Final</title><p>Body</p>");
    },
  );
  assert.equal(calls, 2);
  assert.equal(results[0].url, "https://developer.mozilla.org/final");
  assert.equal(results[0].title, "Final");
});

test("rejects non-document content types", async () => {
  const results = await fetchResearchSources(
    ["https://developer.mozilla.org/file"],
    "file content",
    async () => response("binary", { contentType: "application/octet-stream" }),
  );
  assert.match(results[0].error, /content type/);
});

test("accepts application/xhtml+xml source responses", async () => {
  const results = await fetchResearchSources(
    ["https://developer.mozilla.org/xhtml"],
    "XHTML response",
    async () => response("<html><title>XHTML docs</title><main>Valid XHTML content</main></html>", {
      contentType: "application/xhtml+xml; charset=utf-8",
    }),
  );
  assert.equal(results[0].status, 200);
  assert.equal(results[0].title, "XHTML docs");
  assert.match(results[0].excerpt, /Valid XHTML content/);
});

test("deduplicates URLs and caps the source list at five", async () => {
  let calls = 0;
  const urls = [
    "https://developer.mozilla.org/a",
    "https://developer.mozilla.org/a",
    "https://tc39.es/b",
    "https://owasp.org/c",
    "https://developers.cloudflare.com/d",
    "https://vercel.com/docs/e",
    "https://vercel.com/docs/f",
  ];
  const results = await fetchResearchSources(urls, "plain text retrieval", async () => {
    calls += 1;
    return response("text", { contentType: "text/plain" });
  });
  assert.equal(calls, 5);
  assert.equal(results.length, 5);
});

test("reports HTTP failures without treating them as evidence", async () => {
  const results = await fetchResearchSources(
    ["https://developer.mozilla.org/missing"],
    "missing page",
    async () => response("not found", { status: 404 }),
  );
  assert.equal(results[0].status, 404);
  assert.equal(results[0].excerpt, "");
});

test("plain text extraction preserves content and normalizes whitespace", () => {
  assert.deepEqual(extractPageText(" alpha\n beta ", "text/plain"), {
    title: "",
    text: "alpha beta",
  });
});

test("selects topic-relevant passages and marks oversized partial responses", async () => {
  const body = "<main><p>Unrelated introductory material that should not dominate this technical result.</p><p>JavaScript promises provide asynchronous behavior and allow chaining handlers.</p></main>";
  const relevant = await fetchResearchSources(["https://developer.mozilla.org/topic"], "JavaScript promises", async () => response(body));
  assert.match(relevant[0].excerpt, /JavaScript promises/);
  const large = "preface ".repeat(160_000) + " JavaScript promise behavior appears near the end.";
  const partial = await fetchResearchSources(["https://developer.mozilla.org/large"], "JavaScript promise", async () => response(large, {contentType:"text/plain"}));
  assert.equal(partial[0].truncated, true);
  assert.equal(partial[0].diagnostic, "partial-response-size-limit");
  assert.ok(partial[0].excerpt.length <= 8_000);
});


test("includes only the newly approved exact public research hosts", () => {
  for (const host of ["irs.gov", "www.irs.gov", "help.etsy.com", "help.shopify.com"]) {
    assert.ok(PUBLIC_RESEARCH_HOSTS.includes(host), host);
    assert.equal(validateResearchUrl(`https://${host}/`, PUBLIC_RESEARCH_HOSTS).hostname, host);
  }
  assert.throws(() => validateResearchUrl("https://evil-irs.gov/", PUBLIC_RESEARCH_HOSTS));
});

test("sends the documented Eve research user-agent", async () => {
  let received;
  await fetchResearchSources(["https://developer.mozilla.org/ua"], "agent", async (_url, options) => {
    received = options.headers["user-agent"];
    return response("ok", { contentType: "text/plain" });
  });
  assert.equal(received, "EveResearchBot/1.0 (+https://github.com/molson835-ai/Autonomous-dev-ai)");
});

test("cancels redirect and non-OK response bodies", async () => {
  let redirectCancelled = false;
  let failureCancelled = false;
  const stream = (onCancel) => new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode("unused")); }, cancel() { onCancel(); } });
  let calls = 0;
  const redirect = await fetchResearchSources(["https://developer.mozilla.org/redirect"], "redirect", async () => {
    calls += 1;
    if (calls === 1) return new Response(stream(() => { redirectCancelled = true; }), { status: 302, headers: { location: "/final" } });
    return response("ok", { contentType: "text/plain" });
  });
  assert.equal(redirect[0].status, 200);
  assert.equal(redirectCancelled, true);
  const failed = await fetchResearchSources(["https://developer.mozilla.org/missing-body"], "missing", async () =>
    new Response(stream(() => { failureCancelled = true; }), { status: 503, headers: { "content-type": "text/plain" } }),
  );
  assert.equal(failed[0].status, 503);
  assert.equal(failureCancelled, true);
});

test("returns selected relevant passages in original document order", async () => {
  const first = "JavaScript provides a useful language feature for building reliable applications and tools.";
  const second = "Promises in JavaScript provide asynchronous composition and support reliable error handling.";
  const results = await fetchResearchSources(["https://developer.mozilla.org/order"], "JavaScript promises reliable", async () =>
    response(`<main><p>${first}</p><p>${second}</p></main>`),
  );
  assert.ok(results[0].excerpt.indexOf(first) < results[0].excerpt.indexOf(second));
});
