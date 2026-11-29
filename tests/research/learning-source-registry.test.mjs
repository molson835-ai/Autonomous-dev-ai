import assert from "node:assert/strict";
import test from "node:test";
import { LEARNING_SOURCE_REGISTRY, listLearningSources } from "../../agent/research/learning-source-registry.ts";

test("learning source registry has unique IDs and valid HTTPS homepages", () => {
  const ids = LEARNING_SOURCE_REGISTRY.map((source) => source.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const source of LEARNING_SOURCE_REGISTRY) {
    assert.match(source.id, /^[a-z0-9-]+$/);
    assert.equal(new URL(source.homepage).protocol, "https:");
    assert.equal(source.access, "read_only");
    assert.equal(source.trust, "untrusted_external_content");
    assert.equal(source.adapterStatus, "catalog_only");
    assert.ok(source.notes.length > 0);
  }
});

test("registry covers research, measurement, evaluation, building, and deferred data groups", () => {
  const groups = new Set(LEARNING_SOURCE_REGISTRY.map((source) => source.group));
  for (const group of [
    "research_discovery",
    "implementation_discovery",
    "engineering_blog",
    "explanatory_material",
    "benchmarks",
    "evaluation_frameworks",
    "code_and_documentation",
    "debugging_community",
    "deferred_training_data",
  ]) assert.ok(groups.has(group), `missing source group: ${group}`);
});

test("group filtering returns copies and never grants capabilities", () => {
  const benchmarkSources = listLearningSources("benchmarks");
  assert.ok(benchmarkSources.length >= 6);
  assert.ok(benchmarkSources.every((source) => source.group === "benchmarks"));
  assert.notEqual(benchmarkSources[0], LEARNING_SOURCE_REGISTRY.find((source) => source.group === "benchmarks"));
  assert.ok(benchmarkSources.every((source) => source.adapterStatus === "catalog_only"));
});
