"use strict";
// 03G.17B: synthetic rehearsal only; no production adapter, endpoint or writer.
const {createHash}=require("node:crypto");
const {isDeepStrictEqual:same}=require("node:util");
const {createReviewGate}=require("../tools/content-review/gate.cjs");
const hash=s=>createHash("sha256").update(s).digest("hex");
const clone=x=>JSON.parse(JSON.stringify(x));
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const SHA=/^[a-f0-9]{40}$/,DIGEST=/^[a-f0-9]{64}$/;
const PATHS=new Set(["data_news.json","data_events.json"]);
const fail=code=>{const e=new Error(code);e.code=code;throw e;};
const exact=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const FLAGS=Object.freeze({synthetic:true,requiresHumanReview:true,writeEnabled:false,mergeEnabled:false,deployEnabled:false,publicationEnabled:false});
const REQ=["id","expectedVersion","expectedContentDigest"];
const fields=["id","actorId","path","version","baseRevision","snapshotDigest","contentDigest","content","archived"];
function createPilot({mode,policy,verifySession,readDraft,readHistoricalSnapshot,readCanonicalSnapshot,readHead}={}){
 if(mode!=="synthetic-rehearsal"||!exact(policy,["historicalRevision","historicalDigest","canonicalRevision"])||!SHA.test(policy.historicalRevision)||!DIGEST.test(policy.historicalDigest)||!SHA.test(policy.canonicalRevision)||policy.historicalRevision===policy.canonicalRevision||![verifySession,readDraft,readHistoricalSnapshot,readCanonicalSnapshot,readHead].every(x=>typeof x==="function"))fail("SYNTHETIC_CONFIGURATION_REQUIRED");
 const p=Object.freeze({...policy}),consumed=new Set();
 async function auth(bearer){
  if(typeof bearer!=="string"||!bearer||bearer.length>16384)fail("FORBIDDEN");
  const a=await verifySession(bearer);
  if(!a||a.role!=="administrator"||a.aal!=="aal2"||a.active!==true||a.sessionValid!==true||typeof a.userId!=="string"||!UUID.test(a.userId)||typeof a.sessionId!=="string"||!UUID.test(a.sessionId))fail("FORBIDDEN");
  return {role:a.role,aal:a.aal,active:true,sessionValid:true,userId:a.userId,sessionId:a.sessionId};
 }
 function request(r){
  if(!exact(r,REQ)||typeof r.id!=="string"||!UUID.test(r.id)||!Number.isSafeInteger(r.expectedVersion)||r.expectedVersion<1||r.expectedVersion>20||typeof r.expectedContentDigest!=="string"||!DIGEST.test(r.expectedContentDigest))fail("INVALID_REQUEST");
  return {...r};
 }
 async function draft(r,a){
  const d=await readDraft({id:r.id,actorId:a.userId});
  if(!exact(d,fields)||d.id!==r.id||d.actorId!==a.userId||d.archived!==false)fail("DRAFT_UNAVAILABLE");
  if(!PATHS.has(d.path))fail("MODULE_NOT_IN_PILOT");
  if(d.version!==r.expectedVersion||d.contentDigest!==r.expectedContentDigest)fail("STALE_DRAFT");
  if(d.baseRevision!==p.historicalRevision||d.snapshotDigest!==p.historicalDigest)fail("UNVERIFIED_HISTORY");
  if(typeof d.content!=="string"||Buffer.byteLength(d.content)>250000||hash(d.content)!==d.contentDigest)fail("CORRUPT_DRAFT");
  return clone(d);
 }
 async function head(){if(await readHead()!==p.canonicalRevision)fail("STALE_BASE");}
 async function snapshots(d){
  const h=await readHistoricalSnapshot({revision:p.historicalRevision,digest:p.historicalDigest,path:d.path});
  const c=await readCanonicalSnapshot({revision:p.canonicalRevision,path:d.path});
  if(!h||h.baseRevision!==p.historicalRevision||h.snapshotDigest!==p.historicalDigest||!c||c.sha!==p.canonicalRevision||!Array.isArray(h.rows)||!Array.isArray(c.rows)||!Array.isArray(h.assets)||!Array.isArray(c.assets))fail("UNVERIFIED_HISTORY");
  // Conservative: no automatic reconciliation where underlying rows/assets differ.
  if(!same(h.rows,c.rows)||!same(h.assets,c.assets))fail("REBASE_CONFLICT");
  return clone({sha:c.sha,rows:c.rows,assets:c.assets});
 }
 async function prepare({bearer,request:raw}={}){
  const a=await auth(bearer),r=request(raw);
  await head();
  const d=await draft(r,a),snap=await snapshots(d);
  const gate=createReviewGate({verifySession:async b=>{const current=await auth(b);if(!same(a,current))fail("FORBIDDEN");return current;},readSnapshot:async path=>{if(path!==d.path)fail("MODULE_NOT_IN_PILOT");return clone(snap);}}); // Fresh head checked before draft read and after all validations.
  const plan=await gate.prepare({bearer,raw:JSON.stringify({path:d.path,baseSha:p.canonicalRevision,content:d.content})});
  if(!same(d,await draft(r,a)))fail("STALE_DRAFT");
  if(!same(snap,await snapshots(d)))fail("REBASE_CONFLICT");
  if(!same(a,await auth(bearer)))fail("FORBIDDEN");
  await head();
  const proposal={kind:"lcm-pilot-review-proposal-v1",draftId:d.id,version:d.version,contentDigest:d.contentDigest,historicalRevision:p.historicalRevision,historicalDigest:p.historicalDigest,canonicalRevision:p.canonicalRevision,canonicalFileDigest:hash(JSON.stringify(snap)),path:d.path,reviewPlanDigest:plan.digest,changes:plan.changes,...FLAGS};
  return {...proposal,proposalDigest:hash(JSON.stringify({proposal,actorId:a.userId,sessionId:a.sessionId}))};
 }
 async function confirm({bearer,request:raw,approvedDigest,decision}={}){
  if(decision!=="approve-isolated-rehearsal"||typeof approvedDigest!=="string"||!DIGEST.test(approvedDigest))fail("EXPLICIT_CONFIRMATION_REQUIRED");
  const proposal=await prepare({bearer,request:raw});
  if(proposal.proposalDigest!==approvedDigest)fail("PROPOSAL_MISMATCH");
  if(consumed.has(approvedDigest))fail("REPLAY");
  consumed.add(approvedDigest); // process-local only; no durable audit or transaction.
  return {kind:"lcm-pilot-confirmation-receipt-v1",draftId:proposal.draftId,version:proposal.version,proposalDigest:approvedDigest,reviewPlanDigest:proposal.reviewPlanDigest,...FLAGS,independentReviewCompleted:false,durable:false};
 }
 return Object.freeze({prepare,confirm});
}
module.exports={createPilot};
