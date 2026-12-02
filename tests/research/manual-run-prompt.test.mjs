import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isExplicitReadOnlyTurn } from "../../agent/lib/tool-access.ts";
import { SOURCE_DEFINED_TOOL_NAMES } from "../../agent/lib/runtime-diagnostics.mjs";

const prompt = await readFile(new URL("../../agent/prompts/owner-approved-manual-run.ts", import.meta.url), "utf8");
const route = await readFile(new URL("../../apps/web/app/api/owner/run-now/route.ts", import.meta.url), "utf8");

test("manual owner run is wired to a stateful task entry point", () => {
  assert.match(route, /OWNER_APPROVED_MANUAL_RUN_PROMPT/);
  assert.equal(isExplicitReadOnlyTurn(prompt), false);
});

test("Eve's source tool inventory exposes no customer-facing or payment capability", () => {
  const prohibited = SOURCE_DEFINED_TOOL_NAMES.filter(name =>
    /(outreach|send_message|send_email|publish|listing|payment|checkout|place_order|fulfill_order)/i.test(name)
  );
  assert.deepEqual(prohibited, []);
});
