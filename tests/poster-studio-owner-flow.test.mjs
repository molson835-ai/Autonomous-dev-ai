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
  assert.match(instructions, /Confirm successful package storage and exact read-back/);
  assert.match(instructions, /Product packages \/ Owner Console/);
});

test("poster workflow stops on Worker errors and does not retry or substitute task proposals", () => {
  assert.match(instructions, /A Worker 403, unavailable tool, validation error, or failed read-back is a hard stop/);
  assert.match(instructions, /do not loop retries/);
  assert.match(instructions, /do not .*substitute a task proposal/);
});

test("poster creation remains private owner chat work and not scheduled or commercial work", () => {
  assert.match(instructions, /owner-chat-only, never scheduled/);
  assert.match(instructions, /does not publish, sell, contact customers, or change commercial permissions/);
});
