"use strict";
// 03G.18M: offline rebase/preflight ONLY. No network, live identities, writer,
// database, PR, merge, deployment, or editorial approval. Do not deploy.
const fs=require("node:fs");
const path=require("node:path");
const {createHash}=require("node:crypto");
const manifest=require("./pilot-baseline.json");
const ROOT=path.resolve(__dirname,"..");
const sha256=x=>createHash("sha256").update(x).digest("hex");
const gitBlob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const fail=c=>{throw Object.assign(new Error(c),{code:c});};
const exact=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const REQUEST=["mode","acknowledgement","observedCanonicalHead","historicalRevision","administrativeSourceRevision","path","version","content","contentDigest"];
const SAFE_FLAGS=Object.freeze({synthetic:true,independentReviewCompleted:false,requiresHumanReview:true,realDraftCreated:false,githubWriteEnabled:false,mergeEnabled:false,deployEnabled:false,publicationEnabled:false});
const ACTOR=Object.freeze({role:"administrator",aal:"aal2",active:true,sessionValid:true,userId:"00000000-0000-4000-8000-000000000001",sessionId:"00000000-0000-4000-8000-000000000002"});
function verifiedInputs(root=ROOT){
 const allowed=["data_news.json","data_events.json","scripts/public-assets.json"];
 if(manifest.status!=="OFFLINE_PILOT_PUBLICATION_BLOCKED"||manifest.limits.publicationEnabled!==false||manifest.files.length!==3||!allowed.every(p=>manifest.files.some(f=>f.path===p))||manifest.allowlist.join(",")!=="data_news.json,data_events.json")fail("MANIFEST_SCOPE_MISMATCH");
 const readPinned=(p,h)=>{const b=fs.readFileSync(path.join(root,p));if(gitBlob(b)!==h)fail("CANONICAL_BLOB_DRIFT:"+p);return b;};
 const inputs={};
 for(const f of manifest.files){
  if(!allowed.includes(f.path)||f.canonicalBlob!==f.historicalBlob||f.canonicalBlob!==f.administrativeBlob)fail("REBASE_CONFLICT");
  const bytes=readPinned(f.path,f.canonicalBlob);
  const rows=JSON.parse(bytes.toString("utf8"));
  if(!Array.isArray(rows)||rows.length!==f.rows)fail("CANONICAL_SCHEMA_DRIFT");
  inputs[f.path]={rows,rawDigest:sha256(bytes),blob:f.canonicalBlob};
 }
 readPinned(manifest.gate.path,manifest.gate.blob);
 readPinned(manifest.gate.safetyPath,manifest.gate.safetyBlob);
 const assets=inputs["scripts/public-assets.json"].rows.filter(x=>typeof x==="string"&&/^[a-z0-9_-]+\.png$/.test(x));
 if(assets.length!==56||new Set(assets).size!==56)fail("CANONICAL_ASSET_DRIFT");
 return {inputs,assets};
}
// The root is solely the local fixture checkout. It is not a configurable remote adapter.
async function prepare(request,{root=ROOT}={}){
 if(!exact(request,REQUEST)||request.mode!=="synthetic-rebase"||request.acknowledgement!=="REBASE_NO_RELEASE_AUTHORIZATION")fail("EXPLICIT_SYNTHETIC_REBASE_REQUIRED");
 request=Object.freeze({...request}); // capture primitive request values before async gate execution
 if(!manifest.allowlist.includes(request.path))fail("MODULE_NOT_IN_PILOT");
 if(request.observedCanonicalHead!==manifest.canonicalRevision)fail("STALE_CANONICAL_HEAD");
 if(request.historicalRevision!==manifest.historicalRevision||request.administrativeSourceRevision!==manifest.administrativeSourceRevision)fail("UNVERIFIED_HISTORY");
 if(!Number.isSafeInteger(request.version)||request.version<1||request.version>20)fail("INVALID_DRAFT_VERSION");
 if(typeof request.content!=="string"||Buffer.byteLength(request.content)>250000||sha256(request.content)!==request.contentDigest)fail("CONTENT_DIGEST_MISMATCH");
 const {inputs,assets}=verifiedInputs(root);
 const base=inputs[request.path],asset=inputs["scripts/public-assets.json"];
 // Reuse the exact canonical gate, not an approximation. All identity and
 // head observations below are synthetic/pinned; nothing is live authenticated.
 const {createReviewGate}=require(path.resolve(root,manifest.gate.path));
 const gate=createReviewGate({verifySession:async token=>token==="fixture-only"?ACTOR:null,readSnapshot:async p=>{if(p!==request.path)fail("MODULE_NOT_IN_PILOT");return {sha:manifest.canonicalRevision,rows:structuredClone(base.rows),assets:structuredClone(assets)};},readHead:async()=>request.observedCanonicalHead});
 const plan=await gate.prepare({bearer:"fixture-only",raw:JSON.stringify({path:request.path,baseSha:manifest.canonicalRevision,content:request.content})});
 // Detect local fixture changes across async plan generation. This is NOT a
 // distributed transaction or a fresh remote head check.
 verifiedInputs(root);
 const receipt={kind:"lcm-03g18m-synthetic-rebase-plan-v1",path:request.path,version:request.version,sourceRevision:request.historicalRevision,administrativeSourceRevision:request.administrativeSourceRevision,canonicalRevision:manifest.canonicalRevision,baseBlob:base.blob,baseRawDigest:base.rawDigest,assetBlob:asset.blob,gateBlob:manifest.gate.blob,safetyBlob:manifest.gate.safetyBlob,inputContentDigest:request.contentDigest,normalizedContentDigest:sha256(plan.content),reviewPlanDigest:plan.digest,changes:plan.changes,...SAFE_FLAGS};
 return Object.freeze({...receipt,receiptDigest:sha256(JSON.stringify(receipt))});
}
// Independent pure reconciliation: never invokes effects or returns release permission.
function reconcile(expected,observed){
 if(!expected||typeof expected.receiptDigest!=="string"||expected.kind!=="lcm-03g18m-synthetic-rebase-plan-v1"||!manifest.allowlist.includes(expected.path)||expected.canonicalRevision!==manifest.canonicalRevision||Object.entries(SAFE_FLAGS).some(([k,v])=>expected[k]!==v))fail("INVALID_EXPECTED_RECEIPT");
 const {receiptDigest,...body}=expected;
 if(sha256(JSON.stringify(body))!==receiptDigest)fail("INVALID_EXPECTED_RECEIPT");
 if(!exact(observed,["state","receiptDigest","path","canonicalRevision","normalizedContentDigest"]))return {status:"RECONCILIATION_REQUIRED",retryAllowed:false,publicationEnabled:false};
 const match=["receiptDigest","path","canonicalRevision","normalizedContentDigest"].every(k=>expected[k]===observed[k]);
 if(observed.state==="simulation_recorded"&&match)return {status:"SIMULATION_MATCHED",retryAllowed:false,publicationEnabled:false};
 return {status:"RECONCILIATION_REQUIRED",retryAllowed:false,publicationEnabled:false};
}
module.exports={prepare,verifiedInputs,reconcile,sha256};
