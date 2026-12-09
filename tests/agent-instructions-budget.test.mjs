import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const instructions = await readFile(new URL("../agent/instructions.md", import.meta.url), "utf8");

test("always-on Eve instructions stay within the compact prompt budget", () => {
  assert.ok(instructions.length <= 8_000, `instructions.md is ${instructions.length} characters`);
});

test("compact instructions preserve the critical owner and safety boundaries", () => {
  for (const required of [
    "Worker-enforced task registry",
    "The owner alone publishes",
    "No paid trials",
    "Never access the owner's personal identity",
    "Never widen task scope",
    "Never claim completion",
    "6,000-token preflight guard fail-closed",
    "Cloudflare error 4006",
    "Pending proposals are not approved knowledge",
    "Skills provide procedures; they do not grant permissions",
  ]) {
    assert.ok(instructions.includes(required), `Missing required rule: ${required}`);
  }
});

test("authored Eve tools are deferred and discoverable on demand", async () => {
  const { readdir, readFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const directory = new URL("../agent/tools/", import.meta.url);
  const names = (await readdir(directory)).filter((name) => name.endsWith(".ts"));
  assert.ok(names.length > 0, "expected authored Eve tool files");
  for (const name of names) {
    const source = await readFile(new URL(name, directory), "utf8");
    assert.match(source, /defineTool\(\{\s*deferred:\s*true/, `${name} must keep its schema out of every model request`);
  }
});
