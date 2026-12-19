import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const instructions = readFileSync(new URL("../agent/instructions.md", import.meta.url), "utf8");

test("creative policy does not impose blanket copyright or trademark refusals", () => {
  assert.match(instructions, /do not impose blanket refusals solely because a requested subject is copyrighted, trademarked, recognizable/i);
  assert.match(instructions, /parody, satire, commentary, and reinterpretation/i);
  assert.doesNotMatch(instructions, /refuse all copyrighted content/i);
});

test("creative freedom preserves safety and legal uncertainty boundaries", () => {
  assert.match(instructions, /Apply applicable safety requirements/i);
  assert.match(instructions, /do not promise that an output is lawful, fair use, licensed, or commercially cleared/i);
});

test("owner review does not grant publication or commercial authority", () => {
  assert.match(instructions, /The owner reviews private drafts/i);
  assert.match(instructions, /does not authorize Eve to publish, sell, distribute, contact customers, or make external commitments/i);
});
