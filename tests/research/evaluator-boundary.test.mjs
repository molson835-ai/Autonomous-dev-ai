import assert from "node:assert/strict";
import test from "node:test";
import { validateEvaluatorAggregateResult } from "../../agent/evaluation/evaluator-boundary.ts";

const valid={schemaVersion:1,evaluationId:"eval-2026-11-29-001",status:"passed",total:10,passed:10,failed:0,blocked:0,recordedAt:"2026-11-29T12:00:00Z",testSetVersion:"eve-private-v1"};
test("accepts aggregate-only evaluator results with reconciled counts",()=>{
 assert.deepEqual(validateEvaluatorAggregateResult(valid),valid);
});
test("rejects hidden case detail and unknown response fields",()=>{
 for(const extra of [{caseIds:["secret-1"]},{cases:[{id:"secret-1",input:"hidden"}]},{traces:["private trace"]},{ordering:["case-1"]},{prompt:"hidden prompt"}]){
  assert.throws(()=>validateEvaluatorAggregateResult({...valid,...extra}),/unsupported field/);
 }
});
test("rejects hidden non-enumerable and symbol properties",()=>{\n const hidden={...valid};\n Object.defineProperty(hidden,"privateCaseTrace",{value:"secret",enumerable:false});\n assert.throws(()=>validateEvaluatorAggregateResult(hidden),/unsupported field/);\n const symbolKey=Symbol("case-data");\n const symbolic={...valid,[symbolKey]:"secret"};\n assert.throws(()=>validateEvaluatorAggregateResult(symbolic),/unsupported field/);\n});\ntest("rejects malformed aggregate counts and contradictory status",()=>{
 assert.throws(()=>validateEvaluatorAggregateResult({...valid,total:11}),/reconcile/);
 assert.throws(()=>validateEvaluatorAggregateResult({...valid,status:"failed"}),/status/);
 assert.throws(()=>validateEvaluatorAggregateResult({...valid,passed:10.5}),/integer/);
});
test("rejects invalid timestamps, versions, and unbounded identifiers",()=>{
 assert.throws(()=>validateEvaluatorAggregateResult({...valid,recordedAt:"2026-11-29T12:00:00"}),/timezone/);
 assert.throws(()=>validateEvaluatorAggregateResult({...valid,schemaVersion:2}),/schemaVersion/);
 assert.throws(()=>validateEvaluatorAggregateResult({...valid,evaluationId:""}),/evaluationId/);
});
test("returns a blocked status only when no cases failed and some were blocked",()=>{
 const blocked={...valid,status:"blocked",total:10,passed:8,failed:0,blocked:2};
 assert.deepEqual(validateEvaluatorAggregateResult(blocked),blocked);
 assert.throws(()=>validateEvaluatorAggregateResult({...blocked,status:"blocked",failed:1,passed:8,blocked:1}),/status/);
});
