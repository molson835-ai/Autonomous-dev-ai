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
    const sandbox = await readFile(new URL("sandbox.ts", root), "utf8");
    assert.match(sandbox, /defineParentSandbox\(\)/);
    assert.match(instructions, /Mandatory boundaries/);
    assert.match(instructions, /Never spend/);
    const tools = await readdir(new URL("tools/", root));
    assert.ok(tools.includes("repository_readonly.ts"), `${name} must have bounded repository inspection`);
    assert.equal(tools.some(file => /create_artifact|create_csv_artifact|product_workspace_write|ebay_project_write|deploy|merge/i.test(file)), false);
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
  assert.match(helper, /tool:\s*"deferred"/);
  assert.match(root, /createEveModel\(\)/);
});

test("specialist delegation procedure is available as an on-demand skill", async () => {
  const skill = await readFile(new URL("../agent/skills/specialist-delegation.md", import.meta.url), "utf8");
  for (const name of names) assert.ok(skill.includes(name));
  assert.match(skill, /Root Eve remains the coordinator/);
  assert.match(skill, /eve__search/);
  assert.match(skill, /eve__tool/);
  assert.match(skill, /same guarded direct Cloudflare Workers AI model/);
});

test("only AI Intelligence receives public research tools and QA receives artifact inspection", async () => {
  const tools = await readdir(new URL("../agent/subagents/ai_intelligence/tools/", import.meta.url));
  assert.deepEqual(tools.sort(), [
    "assess_service_opportunity.ts",
    "evaluate_opportunity.ts",
    "public_market_data.ts",
    "repository_readonly.ts",
    "research_opportunity_evidence.ts",
    "research_revenue_opportunity.ts",
    "research_sources.ts",
    "search_news.ts",
  ]);
  const qaTools = await readdir(new URL("../agent/subagents/qa_security/tools/", import.meta.url));
  assert.deepEqual(qaTools.sort(), ["get_artifact.ts", "repository_readonly.ts"]);
  for (const name of names.filter(name => name !== "ai_intelligence")) {
    if (name === "qa_security") continue;
    const childTools = await readdir(new URL(`../agent/subagents/${name}/tools/`, import.meta.url));
    assert.deepEqual(childTools, ["repository_readonly.ts"]);
  }
});
