import assert from "node:assert/strict";
import test from "node:test";
import { EVALUATION_RUN_SCHEMA_VERSION, validateEvaluationRun, compareEvaluationRuns } from "../../agent/evaluation/evaluation-run.ts";
import { CAPABILITY_DIMENSIONS } from "../../agent/evaluation/capability-benchmark.ts";

const makeRun=(overrides={})=>{
 const {metadata:metadataOverrides={},snapshot:snapshotOverrides={},...runOverrides}=overrides;
 const runId=runOverrides.runId??"run-current";
 const recordedAt=runOverrides.recordedAt??"2026-11-29T12:00:00.000Z";
 return {schemaVersion:EVALUATION_RUN_SCHEMA_VERSION,runId,recordedAt,metadata:{provider:"cloudflare-workers-ai",model:"glm-4.7-flash",promptVersion:"prompt-v3",codeRevision:"abcdef1234567890",testSetVersion:"eve-core-v1",...metadataOverrides},snapshot:{runId,recordedAt,cases:CAPABILITY_DIMENSIONS.map((dimension,index)=>({id:`case.${dimension}`,dimension,status:index===0?"passed":"failed",evidenceRef:`ci://run/${runId}/${dimension}`})),...snapshotOverrides},...runOverrides};
};
test("accepts a versioned run with reproducibility metadata",()=>{
 const run=validateEvaluationRun(makeRun());
 assert.equal(run.schemaVersion,1);
 assert.equal(run.metadata.model,"glm-4.7-flash");
});
test("rejects missing or unbounded metadata",()=>{
 assert.throws(()=>validateEvaluationRun(makeRun({metadata:{model:""}})),/metadata/);
 assert.throws(()=>validateEvaluationRun(makeRun({metadata:{provider:"x".repeat(161)}})),/metadata/);
 assert.throws(()=>validateEvaluationRun(makeRun({metadata:{codeRevision:"not-a-revision"}})),/codeRevision/);
});
test("requires timezone-aware timestamps",()=>{
 assert.throws(()=>validateEvaluationRun(makeRun({recordedAt:"2026-11-29T12:00:00"})),/timezone/);
});
test("requires envelope and snapshot run IDs and timestamps to match",()=>{
 assert.throws(()=>validateEvaluationRun(makeRun({snapshot:{runId:"different"}})),/match/);
 assert.throws(()=>validateEvaluationRun(makeRun({snapshot:{recordedAt:"2026-11-28T12:00:00Z"}})),/match/);
});
test("rejects unsupported schema versions",()=>{
 assert.throws(()=>validateEvaluationRun(makeRun({schemaVersion:2})),/schemaVersion/);
});
test("compares only matching test-set versions and stable case identities",()=>{
 const current=makeRun({runId:"current"});
 const baseline=makeRun({runId:"baseline",recordedAt:"2026-11-28T12:00:00Z"});
 const report=compareEvaluationRuns(current,baseline);
 assert.equal(report.totalCases,CAPABILITY_DIMENSIONS.length);
 assert.throws(()=>compareEvaluationRuns(current,makeRun({runId:"future-baseline",recordedAt:"2026-11-30T12:00:00Z"})),/baseline must precede current/);
 assert.throws(()=>compareEvaluationRuns(current,makeRun({runId:"baseline",metadata:{testSetVersion:"eve-core-v2"}})),/testSetVersion/);
 assert.throws(()=>compareEvaluationRuns(current,makeRun({runId:"baseline",recordedAt:"2026-11-28T12:00:00Z",snapshot:{cases:[{id:"different.case",dimension:"research",status:"passed",evidenceRef:"ci://different"}]}})),/case IDs/);
});
