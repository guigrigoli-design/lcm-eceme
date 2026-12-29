"use strict";
// 03G.17C: isolated SQLite rehearsal only. No live credentials, network, or production writer.
const {DatabaseSync}=require("node:sqlite");
const {isAbsolute}=require("node:path");
const {isDeepStrictEqual:same}=require("node:util");
const {createHash}=require("node:crypto");
const {createReviewGate}=require("../tools/content-review/gate.cjs");
const {createGithubWriter}=require("../tools/content-review/writer.cjs");
const {createFixtureRemote,observeFixture}=require("./fixture-remote.cjs");
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const DIG=/^[a-f0-9]{64}$/,SHA=/^[a-f0-9]{40}$/;
const fail=code=>{const e=new Error(code);e.code=code;throw e;};
const digest=s=>createHash("sha256").update(s).digest("hex");
const flags=Object.freeze({synthetic:true,publicationEnabled:false,writeEnabled:false,mergeEnabled:false,deployEnabled:false});
function createJournal({mode,filename,prepare,verifySession,readDraft,readHead,readCanonicalSnapshot,fixtureFilename,fixtureFault}={}){
 if(mode!=="synthetic-rehearsal"||typeof filename!=="string"||!isAbsolute(filename)||!filename.endsWith(".sqlite")||![prepare,verifySession,readDraft,readHead].every(f=>typeof f==="function"))fail("ISOLATED_CONFIGURATION_REQUIRED");
 const db=new DatabaseSync(filename);
 db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;");
 db.exec(`
 CREATE TABLE IF NOT EXISTS proposals(
 digest TEXT PRIMARY KEY, plan_digest TEXT NOT NULL UNIQUE, draft_id TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 20), content_digest TEXT NOT NULL,
 path TEXT NOT NULL CHECK(path IN ('data_news.json','data_events.json')),
 base_sha TEXT NOT NULL, author TEXT NOT NULL, state TEXT NOT NULL
 CHECK(state IN ('submitted','approved','rejected','simulation_pending','simulation_complete','reconciliation_required')),
 reviewer TEXT, UNIQUE(draft_id,version), CHECK(reviewer IS NULL OR reviewer<>author)
 );
 CREATE TABLE IF NOT EXISTS audit(
 seq INTEGER PRIMARY KEY AUTOINCREMENT, digest TEXT NOT NULL REFERENCES proposals(digest),
 operation TEXT NOT NULL, actor TEXT NOT NULL, ts TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
 );
 CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT,'append only'); END;
 CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT,'append only'); END;
 `);
 const get=d=>db.prepare("SELECT * FROM proposals WHERE digest=?").get(d);
 const log=(d,op,a)=>db.prepare("INSERT INTO audit(digest,operation,actor) VALUES(?,?,?)").run(d,op,a);
 function tx(fn){db.exec("BEGIN IMMEDIATE");try{const r=fn();db.exec("COMMIT");return r;}catch(e){db.exec("ROLLBACK");throw e;}}
 async function auth(b){
  if(typeof b!=="string"||!b||b.length>16384)fail("FORBIDDEN");
  const a=await verifySession(b);
  if(!a||a.role!=="administrator"||a.aal!=="aal2"||a.active!==true||a.sessionValid!==true||typeof a.userId!=="string"||!UUID.test(a.userId)||typeof a.sessionId!=="string"||!UUID.test(a.sessionId))fail("FORBIDDEN");
  return {userId:a.userId,sessionId:a.sessionId};
 }
 async function check(b,a){if(!same(a,await auth(b)))fail("FORBIDDEN");}
 function row(d){if(typeof d!=="string"||!DIG.test(d))fail("INVALID_DIGEST");const r=get(d);if(!r)fail("NOT_FOUND");return r;}
 async function current(r){
  const d=await readDraft({id:r.draft_id,actorId:r.author});
  if(!d||d.id!==r.draft_id||d.actorId!==r.author||d.version!==r.version||d.contentDigest!==r.content_digest||d.path!==r.path||d.archived!==false||typeof d.content!=="string"||digest(d.content)!==r.content_digest)fail("STALE_DRAFT");
  if(await readHead()!==r.base_sha)fail("STALE_BASE");
  return d;
 }
 function transition(r,from,to,actor,reviewer=null){
  return tx(()=>{const updated=db.prepare("UPDATE proposals SET state=?,reviewer=COALESCE(?,reviewer) WHERE digest=? AND state=?").run(to,reviewer,r.digest,from);
   if(updated.changes!==1)fail("STATE_CONFLICT");log(r.digest,to,actor);return {digest:r.digest,state:to,...flags};});
 }
 async function submit({bearer,request,approvedDigest}={}){
  const a=await auth(bearer);
  if(typeof approvedDigest!=="string"||!DIG.test(approvedDigest))fail("INVALID_APPROVAL");
  const p=await prepare({bearer,request});
  if(!p||p.kind!=="lcm-pilot-review-proposal-v1"||p.synthetic!==true||p.requiresHumanReview!==true||p.publicationEnabled!==false||p.writeEnabled!==false||p.mergeEnabled!==false||p.deployEnabled!==false||p.proposalDigest!==approvedDigest||!DIG.test(p.reviewPlanDigest)||!DIG.test(p.contentDigest)||!UUID.test(p.draftId)||!Number.isSafeInteger(p.version)||p.version<1||p.version>20||!SHA.test(p.canonicalRevision)||!["data_news.json","data_events.json"].includes(p.path))fail("INVALID_APPROVAL");
  const r={draft_id:p.draftId,version:p.version,content_digest:p.contentDigest,path:p.path,base_sha:p.canonicalRevision,author:a.userId};
  await current(r);await check(bearer,a);
  return tx(()=>{if(db.prepare("SELECT 1 FROM proposals WHERE digest=? OR plan_digest=? OR (draft_id=? AND version=?)").get(p.proposalDigest,p.reviewPlanDigest,p.draftId,p.version))fail("DUPLICATE");
   db.prepare("INSERT INTO proposals(digest,plan_digest,draft_id,version,content_digest,path,base_sha,author,state) VALUES(?,?,?,?,?,?,?,?, 'submitted')").run(p.proposalDigest,p.reviewPlanDigest,p.draftId,p.version,p.contentDigest,p.path,p.canonicalRevision,a.userId);
   log(p.proposalDigest,"submitted",a.userId);return {digest:p.proposalDigest,state:"submitted",...flags};});
 }
 async function review({bearer,proposalDigest,decision}={}){
  const a=await auth(bearer),r=row(proposalDigest);
  if(a.userId===r.author)fail("SELF_REVIEW");
  if(r.state!=="submitted")fail("STATE_CONFLICT");
  if(decision!=="approve"&&decision!=="reject")fail("INVALID_DECISION");
  if(decision==="approve")await current(r);
  await check(bearer,a);
  return transition(r,"submitted",decision==="approve"?"approved":"rejected",a.userId,a.userId);
 }
 async function beginSimulation({bearer,proposalDigest}={}){
  const a=await auth(bearer),r=row(proposalDigest);
  if(a.userId!==r.reviewer||a.userId===r.author)fail("FORBIDDEN");
  if(r.state!=="approved")fail("STATE_CONFLICT");
  await current(r);await check(bearer,a);
  return transition(r,"approved","simulation_pending",a.userId);
 }
 // Completion merely acknowledges a synthetic local fixture; never contacts GitHub.
 async function finishSimulation({bearer,proposalDigest,outcome}={}){
  const a=await auth(bearer),r=row(proposalDigest);
  if(a.userId!==r.reviewer||a.userId===r.author)fail("FORBIDDEN");
  if(r.state!=="simulation_pending")fail("STATE_CONFLICT");
  if(outcome!=="synthetic-success"&&outcome!=="uncertain")fail("INVALID_OUTCOME");
  if(outcome==="synthetic-success"){if(db.prepare("SELECT 1 FROM audit WHERE digest=? AND operation=\'writer_started\'").get(r.digest))fail("WRITER_REQUIRES_EVIDENCE");await current(r);await check(bearer,a);}
  else await check(bearer,a);
  return transition(r,"simulation_pending",outcome==="synthetic-success"?"simulation_complete":"reconciliation_required",a.userId);
 }
 async function executeWriter({bearer,proposalDigest}={}){
  if(typeof readCanonicalSnapshot!=="function"||typeof fixtureFilename!=="string"||!isAbsolute(fixtureFilename)||!fixtureFilename.endsWith(".sqlite")||fixtureFilename===filename)fail("FIXTURE_CONFIGURATION_REQUIRED");
  const a=await auth(bearer),r=row(proposalDigest);
  if(a.userId!==r.reviewer||a.userId===r.author)fail("FORBIDDEN");
  if(r.state!=="approved")fail("STATE_CONFLICT");
  const d=await current(r);
  const gate=createReviewGate({verifySession:async b=>{await check(b,a);return {...a,role:"administrator",aal:"aal2",active:true,sessionValid:true};},readSnapshot:async path=>{if(path!==r.path)fail("INVALID_PLAN");return readCanonicalSnapshot({revision:r.base_sha,path});},readHead});
  const plan=await gate.prepare({bearer,raw:JSON.stringify({path:r.path,baseSha:r.base_sha,content:d.content})});
  if(plan.digest!==r.plan_digest||plan.path!==r.path||plan.baseSha!==r.base_sha)fail("PLAN_MISMATCH");
  await current(r);await check(bearer,a);
  tx(()=>{if(db.prepare("UPDATE proposals SET state='simulation_pending' WHERE digest=? AND state='approved'").run(r.digest).changes!==1)fail("STATE_CONFLICT");log(r.digest,"simulation_pending",a.userId);log(r.digest,"writer_started",a.userId);});
  let remote;
  const record=op=>tx(()=>{if(get(r.digest)?.state!=="simulation_pending")fail("STATE_CONFLICT");log(r.digest,op,a.userId);});
  const verify=async()=>{await check(bearer,a);await current(r);};
  const effect=async(name,fn)=>{await verify();record("before_"+name);const v=await fn();record("after_"+name);return v;};
  try{
   remote=createFixtureRemote({filename:fixtureFilename,baseSha:r.base_sha,planDigest:r.plan_digest,path:r.path,content:plan.content,fault:fixtureFault});
   const writer=createGithubWriter({request:remote.request,installationToken:"ghs_SYNTHETIC_TEST_ONLY"});
   const baseTree=await effect("base_tree",()=>writer.baseTree(plan));
   const tree=await effect("tree",()=>writer.createTree(plan,baseTree));
   const commit=await effect("commit",()=>writer.createCommit(plan,tree));
   const ref=await effect("ref",()=>writer.createRef(plan,commit));
   const pr=await effect("pr",()=>writer.createDraftPR(plan,commit));
   await verify();
   const result=transition(r,"simulation_pending","simulation_complete",a.userId);
   return {...result,kind:"synthetic-draft-pr",commitSha:commit,ref,prNumber:pr};
  }catch{
   // A fixture effect may have succeeded before acknowledgement. Never repeat or undo it.
   try{transition(r,"simulation_pending","reconciliation_required",a.userId);}catch{}
   fail("RECONCILIATION_REQUIRED");
  }finally{remote?.close();}
 }
 async function observeWriter({bearer,proposalDigest}={}){
  const a=await auth(bearer),r=row(proposalDigest);
  if(a.userId!==r.reviewer||a.userId===r.author)fail("FORBIDDEN");
  if(!["simulation_pending","simulation_complete","reconciliation_required"].includes(r.state)||!db.prepare("SELECT 1 FROM audit WHERE digest=? AND operation='writer_started'").get(r.digest))fail("STATE_CONFLICT");
  if(typeof fixtureFilename!=="string")fail("FIXTURE_CONFIGURATION_REQUIRED");
  // Observe the fixture, not the live GitHub API, without mutating either ledger.
  const effects=observeFixture(fixtureFilename,r.plan_digest);
  await check(bearer,a);
  return {digest:r.digest,state:r.state,observedStages:effects.map(x=>x.stage),fixtureEffects:effects,...flags};
 }
 async function inspect({bearer,proposalDigest}={}){
  const a=await auth(bearer),r=row(proposalDigest);
  if(r.state!=="submitted"&&a.userId!==r.author&&a.userId!==r.reviewer)fail("FORBIDDEN");
  return {digest:r.digest,planDigest:r.plan_digest,contentDigest:r.content_digest,baseSha:r.base_sha,state:r.state,path:r.path,version:r.version,events:db.prepare("SELECT seq,operation,ts FROM audit WHERE digest=? ORDER BY seq").all(r.digest),...flags};
 }
 return Object.freeze({submit,review,beginSimulation,finishSimulation,executeWriter,observeWriter,inspect,close:()=>db.close()});
}
module.exports={createJournal};
