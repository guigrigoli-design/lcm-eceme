"use strict";
// Only local fixture databases. No network clients, credentials, live targets,
// real reviewer, real PR/merge, Worker artifact, deployment or release grant.
const {DatabaseSync}=require("node:sqlite"),{randomUUID}=require("node:crypto");
const {realpathSync,statSync}=require("node:fs"),{join}=require("node:path");
const {isDeepStrictEqual:eq}=require("node:util");
const {prepare,sha256,reconcile}=require("../03g18m/rebase-pilot.cjs");
const SCOPE="LOCAL_SYNTHETIC_ONLY";
const STAGES=Object.freeze(["proposal","draft_pr","fixture_merge","fixture_upload","fixture_preview","fixture_promote","fixture_rollback"]);
const PROVIDERS=Object.freeze(["supabase","github","github","cloudflare","cloudflare","cloudflare","cloudflare"]);
const BASE_VERSION="00000000-0000-4000-8000-000000000010",BASE_DEPLOYMENT="00000000-0000-4000-8000-000000000011";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const hash=x=>sha256(JSON.stringify(x));
const need=(v,c)=>{if(!v)throw Object.assign(Error(c),{code:c});};
const safety=Object.freeze({scope:SCOPE,publication:"BLOCKED",publicationEnabled:false,independentReviewCompleted:false,mutationAllowed:false,retryAllowed:false});
const result=(stage,status,reason)=>({stage,status,reason,...safety});
const get=(db,sql,...p)=>db.prepare(sql).get(...p);
const all=(db,sql,...p)=>db.prepare(sql).all(...p).map(x=>({...x}));
function tx(db,fn){db.exec("BEGIN IMMEDIATE");try{const r=fn();db.exec("COMMIT");return r;}catch(e){db.exec("ROLLBACK");throw e;}}
function readTx(db,fn){db.exec("BEGIN");try{const r=fn();db.exec("COMMIT");return r;}catch(e){db.exec("ROLLBACK");throw e;}}
function dbOpen(file){const db=new DatabaseSync(file);db.exec("PRAGMA busy_timeout=8000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;");return db;}
async function open(dir,request){
 // Recompute the synthetic plan from pinned canonical bytes, not an arbitrary caller-supplied receipt.
 const receipt=await prepare(request);
 need(receipt.synthetic===true&&receipt.publicationEnabled===false&&receipt.independentReviewCompleted===false,"NON_SYNTHETIC_PLAN");
 need(statSync(dir).isDirectory(),"FIXTURE_DIRECTORY_REQUIRED");dir=realpathSync(dir);
 const binding={scope:SCOPE,path:receipt.path,version:receipt.version,canonicalRevision:receipt.canonicalRevision,baseBlob:receipt.baseBlob,receiptDigest:receipt.receiptDigest,reviewPlanDigest:receipt.reviewPlanDigest,normalizedContentDigest:receipt.normalizedContentDigest};
 const planId=hash(binding);
 // This is only a fixture marker derived from the normalized proposal. It is not a Worker/build SHA.
 const artifactMarker=hash(["not-an-artifact",planId,receipt.normalizedContentDigest]);
 const key=n=>hash([planId,STAGES[n],PROVIDERS[n],n]);
 const handles=[];
 function initialized(name){
  const db=dbOpen(join(dir,name+".sqlite"));handles.push(db);
  tx(db,()=>{
   db.exec("CREATE TABLE IF NOT EXISTS binding(id INTEGER PRIMARY KEY CHECK(id=1), plan_id TEXT NOT NULL, body TEXT NOT NULL);");
   db.prepare("INSERT OR IGNORE INTO binding VALUES(1,?,?)").run(planId,JSON.stringify(binding));
   const row=get(db,"SELECT * FROM binding WHERE id=1");
   need(row.plan_id===planId&&row.body===JSON.stringify(binding),"PLAN_BINDING_MISMATCH");
  });return db;
 }
 let j,stores;
 try{
  j=initialized("journal");
  j.exec(`CREATE TABLE IF NOT EXISTS operations(ordinal INTEGER PRIMARY KEY, stage TEXT UNIQUE NOT NULL, k TEXT UNIQUE NOT NULL, state TEXT NOT NULL CHECK(state IN ('intent','acknowledged','confirmed')), ack TEXT, proof TEXT);
  CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY, ordinal INTEGER NOT NULL, event TEXT NOT NULL, UNIQUE(ordinal,event), FOREIGN KEY(ordinal) REFERENCES operations(ordinal));
  CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT,'append only'); END;
  CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT,'append only'); END;`);
  stores=Object.fromEntries(["supabase","github","cloudflare"].map(name=>[name,initialized(name)]));
  for(const db of Object.values(stores))db.exec("CREATE TABLE IF NOT EXISTS effects(ordinal INTEGER PRIMARY KEY, stage TEXT UNIQUE NOT NULL,k TEXT UNIQUE NOT NULL,effect_id TEXT UNIQUE NOT NULL,proof TEXT NOT NULL);");
  stores.cloudflare.exec(`CREATE TABLE IF NOT EXISTS traffic(id INTEGER PRIMARY KEY CHECK(id=1),deployment_id TEXT NOT NULL,version_id TEXT NOT NULL,percentage INTEGER NOT NULL);
  INSERT OR IGNORE INTO traffic VALUES(1,'${BASE_DEPLOYMENT}','${BASE_VERSION}',100);`);
 }catch(e){for(const d of handles.reverse())d.close();throw e;}
 function verifyBinding(db){const r=get(db,"SELECT plan_id,body FROM binding WHERE id=1");need(r?.plan_id===planId&&r.body===JSON.stringify(binding),"PLAN_BINDING_MISMATCH");}
 function expected(n,id,prior){
  need(UUID.test(id)&&id!==BASE_VERSION&&id!==BASE_DEPLOYMENT&&!prior.some(x=>x.effectId===id),"INVALID_FIXTURE_ID");
  const previous=n?prior[n-1].effectId:null;
  const detail=[
   ()=>({draftVersion:binding.version,approval:"NOT_REVIEWED"}),
   ()=>({proposalId:prior[0].effectId,draft:true}),
   ()=>({draftPrId:prior[1].effectId,fixtureMergeMarker:hash(["not-a-commit",planId,prior[1].effectId])}),
   ()=>({fixtureMergeId:prior[2].effectId,fixtureVersionId:id,artifactMarker}),
   ()=>({fixtureVersionId:prior[3].effectId,authorizedFixtureAllowed:true,unauthorizedFixtureDenied:true}),
   ()=>({beforeDeploymentId:BASE_DEPLOYMENT,beforeVersionId:BASE_VERSION,deploymentId:id,versionId:prior[3].effectId,percentage:100}),
   ()=>({beforeDeploymentId:prior[5].effectId,beforeVersionId:prior[3].effectId,deploymentId:id,versionId:BASE_VERSION,percentage:100})
  ][n]();
  return {scope:SCOPE,planId,ordinal:n,stage:STAGES[n],provider:PROVIDERS[n],key:key(n),effectId:id,previousEffectId:previous,binding,detail,publicationEnabled:false,independentReviewCompleted:false};
 }
 function journal(){
  verifyBinding(j);
  const rows=all(j,"SELECT * FROM operations ORDER BY ordinal"),prior=[];
  need(rows.length<=STAGES.length,"JOURNAL_SEQUENCE_DRIFT");
  for(let n=0;n<rows.length;n++){
   const r=rows[n];
   need(r.ordinal===n&&r.stage===STAGES[n]&&r.k===key(n),"JOURNAL_SEQUENCE_DRIFT");
   if(r.state==="intent"){need(n===rows.length-1&&r.ack===null&&r.proof===null,"JOURNAL_STATE_DRIFT");continue;}
   need((r.state==="acknowledged"||r.state==="confirmed")&&typeof r.ack==="string","JOURNAL_STATE_DRIFT");
   const a=JSON.parse(r.ack),p=expected(n,a.effectId,prior);
   need(eq(a,p),"JOURNAL_ACK_MISMATCH");
   if(r.state==="acknowledged"){need(n===rows.length-1&&r.proof===null,"JOURNAL_STATE_DRIFT");}
   else need(typeof r.proof==="string"&&eq(JSON.parse(r.proof),p),"JOURNAL_PROOF_MISMATCH");
   prior.push(p);
  }
  const events=all(j,"SELECT ordinal,event FROM events ORDER BY seq");
  const want=rows.flatMap(r=>[{ordinal:r.ordinal,event:"intent"},...(r.state==="intent"?[]:[{ordinal:r.ordinal,event:"acknowledged"}]),...(r.state==="confirmed"?[{ordinal:r.ordinal,event:"confirmed"}]:[])]);
  need(eq(events,want),"JOURNAL_EVENT_DRIFT");
  return {rows,prior};
 }
 function observe(){
  const {rows,prior}=readTx(j,journal),observed=[];
  let traffic;
  // Each provider is read in a local transaction; these are NOT a distributed snapshot.
  for(const [name,db] of Object.entries(stores)){
   const part=readTx(db,()=>{verifyBinding(db);return {rows:all(db,"SELECT * FROM effects ORDER BY ordinal"),traffic:name==="cloudflare"?{...get(db,"SELECT deployment_id,version_id,percentage FROM traffic WHERE id=1")}:null};});
   if(part.traffic)traffic=part.traffic;
   for(const r of part.rows){need(PROVIDERS[r.ordinal]===name,"PROVIDER_SCOPE_MISMATCH");observed.push(r);}
  }
  observed.sort((a,b)=>a.ordinal-b.ordinal);
  need(observed.length<=rows.length,"UNEXPECTED_PROVIDER_EFFECT");
  const proofs=[];
  for(let n=0;n<observed.length;n++){
   const row=observed[n];
   need(row.ordinal===n&&row.stage===STAGES[n]&&row.k===key(n),"PROVIDER_SEQUENCE_DRIFT");
   const p=expected(n,row.effect_id,proofs);
   need(eq(JSON.parse(row.proof),p),"PROVIDER_PROOF_MISMATCH");
   if(prior[n])need(eq(prior[n],p),"ACKNOWLEDGED_EFFECT_MISMATCH");
   proofs.push(p);
  }
  need(prior.length<=proofs.length,"ACKNOWLEDGED_EFFECT_MISSING");
  const last=proofs.length>=7?proofs[6]:proofs.length>=6?proofs[5]:null;
  const want=last?{deployment_id:last.detail.deploymentId,version_id:last.detail.versionId,percentage:100}:{deployment_id:BASE_DEPLOYMENT,version_id:BASE_VERSION,percentage:100};
  need(eq(traffic,want),"TRAFFIC_DRIFT");
  // Prove the actual rebase receipt on the proposal stage using 03G.18M's pure reconciler.
  if(proofs[0])need(reconcile(receipt,{state:"simulation_recorded",receiptDigest:proofs[0].binding.receiptDigest,path:proofs[0].binding.path,canonicalRevision:proofs[0].binding.canonicalRevision,normalizedContentDigest:proofs[0].binding.normalizedContentDigest}).status==="SIMULATION_MATCHED","REBASE_RECONCILIATION_FAILED");
  return {rows,prior,proofs,traffic};
 }
 function claim(n){return tx(j,()=>{
  const {rows}=journal();
  if(rows[n])return false;
  need(rows.length===n&&rows.every(r=>r.state==="confirmed"),"PREDECESSOR_NOT_CONFIRMED");
  j.prepare("INSERT INTO operations VALUES(?,?,?,'intent',NULL,NULL)").run(n,STAGES[n],key(n));
  j.prepare("INSERT INTO events(ordinal,event) VALUES(?,'intent')").run(n);return true;
 });}
 function effect(n){
  const readback=observe();
  need(readback.rows[n]?.state==="intent"&&readback.proofs.length===n,"EFFECT_ALREADY_PRESENT_OR_DRIFT");
  // Only the fresh claimant can call this private fixture function. No exported provider writer.
  const db=stores[PROVIDERS[n]],proof=expected(n,randomUUID(),readback.proofs);
  return tx(db,()=>{
   verifyBinding(db);
   need(!get(db,"SELECT ordinal FROM effects WHERE ordinal=?",n),"EFFECT_ALREADY_PRESENT");
   if(n>=5){
    const t=get(db,"SELECT deployment_id,version_id,percentage FROM traffic WHERE id=1");
    need(t.deployment_id===proof.detail.beforeDeploymentId&&t.version_id===proof.detail.beforeVersionId&&t.percentage===100,"TRAFFIC_DRIFT");
    db.prepare("UPDATE traffic SET deployment_id=?,version_id=?,percentage=100 WHERE id=1").run(proof.detail.deploymentId,proof.detail.versionId);
   }
   db.prepare("INSERT INTO effects VALUES(?,?,?,?,?)").run(n,STAGES[n],key(n),proof.effectId,JSON.stringify(proof));return proof;
  });
 }
 function acknowledge(n,proof){return tx(j,()=>{
  const {rows,prior}=journal();need(rows[n]?.state==="intent"&&eq(proof,expected(n,proof.effectId,prior)),"ACK_INCONSISTENT");
  need(j.prepare("UPDATE operations SET state='acknowledged',ack=? WHERE ordinal=? AND state='intent'").run(JSON.stringify(proof),n).changes===1,"ACK_RACE");
  j.prepare("INSERT INTO events(ordinal,event) VALUES(?,'acknowledged')").run(n);
 });}
 function confirm(n,proof){return tx(j,()=>{
  const {rows,prior}=journal(),r=rows[n];need(r&&eq(prior[n],proof),"CONFIRMATION_MISMATCH");
  if(r.state==="confirmed")return "ALREADY_CONFIRMED";
  need(r.state==="acknowledged","ACK_REQUIRED");
  need(j.prepare("UPDATE operations SET state='confirmed',proof=? WHERE ordinal=? AND state='acknowledged'").run(JSON.stringify(proof),n).changes===1,"CONFIRM_RACE");
  j.prepare("INSERT INTO events(ordinal,event) VALUES(?,'confirmed')").run(n);return "CONFIRMED";
 });}
 const stop=(fault,point)=>{if(fault===point)process.exit({after_intent:91,after_provider:92,after_ack:93,after_readback:94}[point]);};
 function recover(n,fault){
  const seen=observe(),r=seen.rows[n],proof=seen.proofs[n];
  if(!r)return result(STAGES[n],"RECONCILIATION_REQUIRED","NO_INTENT");
  if(r.state==="intent")return result(STAGES[n],"RECONCILIATION_REQUIRED",proof?"EFFECT_OBSERVED_WITHOUT_ACK":"NO_ACK_NO_EFFECT_PROVEN");
  need(proof,"ACKNOWLEDGED_EFFECT_MISSING");
  stop(fault,"after_readback");
  return result(STAGES[n],confirm(n,proof),"EXACT_FIXTURE_ACK_AND_READBACK");
 }
 function run(stage,{fault}={}){
  const n=STAGES.indexOf(stage);need(n>=0,"UNKNOWN_STAGE");
  need(fault===undefined||["after_intent","after_provider","after_ack","after_readback"].includes(fault),"UNKNOWN_FAULT");
  try{
   observe(); // never create a new intent over inconsistent observations.
   const fresh=claim(n);
   if(!fresh)return recover(n,fault);
   stop(fault,"after_intent");
   const proof=effect(n);
   stop(fault,"after_provider");
   acknowledge(n,proof);
   stop(fault,"after_ack");
   return recover(n,fault);
  }catch(e){return result(stage,"RECONCILIATION_REQUIRED",e.code||"LOCAL_OBSERVATION_UNCERTAIN");}
 }
 function reconcileOnly(stage){const n=STAGES.indexOf(stage);need(n>=0,"UNKNOWN_STAGE");try{return recover(n);}catch(e){return result(stage,"RECONCILIATION_REQUIRED",e.code||"LOCAL_OBSERVATION_UNCERTAIN");}}
 function inspect(){const o=observe();return {binding,planId,operations:o.rows.map(r=>({stage:r.stage,state:r.state})),proofs:o.proofs,traffic:o.traffic,...safety};}
 return Object.freeze({run,reconcileOnly,inspect,close(){for(const d of handles.reverse())d.close();}});
}
module.exports={open,STAGES,BASE_VERSION,BASE_DEPLOYMENT};
