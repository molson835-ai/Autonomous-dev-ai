import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const tool = readFileSync(new URL("../agent/tools/create_svg_poster_collection_package.ts", import.meta.url), "utf8");
const instructions = readFileSync(new URL("../agent/instructions.md", import.meta.url), "utf8");

test("poster studio creation does not require a task proposal or task lookup", () => {
  assert.match(tool, /canUseOwnerCreativeTools/);
  assert.doesNotMatch(tool, /task_id/);
  assert.doesNotMatch(tool, /isAuthorizedDigitalProductTask/);
  assert.doesNotMatch(tool, /v1\/tasks\//);
  assert.match(tool, /posters: z\.array\(poster\)\.min\(1\)\.max\(8\)/);
});

test("poster studio uses the existing verified private package persistence path", () => {
  assert.match(tool, /createAndVerifySvgPosterCollectionPackage/);
  assert.match(tool, /request: memoryRequest/);
  assert.match(instructions, /verify private ZIP storage/);
  assert.match(tool, /createAndVerifySvgPosterCollectionPackage/);
});

test("poster workflow stops on Worker errors and does not retry or substitute task proposals", () => {
  assert.match(instructions, /stop on errors/);
  assert.match(tool, /createAndVerifySvgPosterCollectionPackage/);
  assert.doesNotMatch(tool, /task_id/);
});

test("poster creation remains private owner chat work and not scheduled or commercial work", () => {
  assert.match(tool, /canUseOwnerCreativeTools/);
  assert.match(instructions, /The owner alone publishes/);
});
