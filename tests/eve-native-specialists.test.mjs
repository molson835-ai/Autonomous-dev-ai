import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";

const names = ["architect", "backend_engineer", "ai_intelligence", "qa_security", "product_engineer", "devops_engineer"];

test("Eve declares six native specialist agents with explicit role boundaries", async () => {
  for (const name of names) {
    const root = new URL(`../agent/subagents/${name}/`, import.meta.url);
    const agent = await readFile(new URL("agent.ts", root), "utf8");
    const instructions = await readFile(new URL("instructions.md", root), "utf8");
    assert.match(agent, /defineSpecialistAgent\(/);
    assert.match(instructions, /Mandatory boundaries/);
    assert.match(instructions, /Never spend/);
  }
});

test("specialists share the guarded provider and bounded session limits", async () => {
  const model = await readFile(new URL("../agent/lib/eve-model.ts", import.meta.url), "utf8");
  const helper = await readFile(new URL("../agent/lib/specialist-agent.ts", import.meta.url), "utf8");
  const root = await readFile(new URL("../agent/agent.ts", import.meta.url), "utf8");
  assert.match(model, /createCloudflareNeuronGuard/);
  assert.match(model, /@cf\/zai-org\/glm-4\.7-flash/);
  assert.match(helper, /MAX_SPECIALIST_INPUT_TOKENS/);
  assert.match(helper, /MAX_SPECIALIST_OUTPUT_TOKENS/);
  assert.match(helper, /defaultTools:\s*false/);
  assert.match(helper, /tool:\s*false/);
  assert.match(root, /createEveModel\(\)/);
});

test("only the AI intelligence specialist receives read-only research tools", async () => {
  const tools = await readdir(new URL("../agent/subagents/ai_intelligence/tools/", import.meta.url));
  assert.deepEqual(tools.sort(), [
    "assess_service_opportunity.ts",
    "evaluate_opportunity.ts",
    "research_opportunity_evidence.ts",
    "research_revenue_opportunity.ts",
    "research_sources.ts",
    "search_news.ts",
  ]);
  for (const name of names.filter(name => name !== "ai_intelligence")) {
    await assert.rejects(readdir(new URL(`../agent/subagents/${name}/tools/`, import.meta.url)), { code: "ENOENT" });
  }
});
