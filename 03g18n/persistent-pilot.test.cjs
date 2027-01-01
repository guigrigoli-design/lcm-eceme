"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {mkdtempSync,rmSync,readdirSync}=require("node:fs"),{tmpdir}=require("node:os"),{join}=require("node:path"),{spawn}=require("node:child_process"),{DatabaseSync}=require("node:sqlite");
const {open,STAGES,BASE_VERSION,BASE_DEPLOYMENT}=require("./persistent-pilot.cjs"),{syntheticRequest}=require("./fixture-request.cjs");
const news="data_news.json",events="data_events.json",cli=join(__dirname,"fixture-request.cjs");
function directory(t){const d=mkdtempSync(join(tmpdir(),"lcm03g18n-"));t.after(()=>rmSync(d,{recursive:true,force:true}));return d;}
async function use(d,file,fn){const o=await open(d,syntheticRequest(file));try{return fn(o);}finally{o.close();}}
async function preceding(d,file,n){for(const stage of STAGES.slice(0,n))await use(d,file,o=>assert.equal(o.run(stage).status,"CONFIRMED"));}
function child(d,file,stage,fault){return new Promise((resolve,reject)=>{const c=spawn(process.execPath,[cli,d,file,stage,...(fault?[fault]:[])]);let stdout="",stderr="";c.stdout.on("data",s=>stdout+=s);c.stderr.on("data",s=>stderr+=s);c.on("error",reject);c.on("close",code=>resolve({code,stdout,stderr}));});}
function modify(d,name,sql,...args){const db=new DatabaseSync(join(d,name+".sqlite"));try{return db.prepare(sql).run(...args);}finally{db.close();}}
function deny(r,reason){assert.equal(r.status,"RECONCILIATION_REQUIRED");if(reason)assert.equal(r.reason,reason);assert.equal(r.retryAllowed,false);assert.equal(r.publicationEnabled,false);assert.equal(r.independentReviewCompleted,false);}
for(const file of [news,events])test("complete isolated chain with reopens: "+file,async t=>{
 const d=directory(t);await preceding(d,file,STAGES.length);
 await use(d,file,o=>{const s=o.inspect();assert.equal(s.binding.path,file);assert.equal(s.operations.length,7);assert.ok(s.operations.every(x=>x.state==="confirmed"));assert.equal(s.proofs.length,7);assert.deepEqual(s.proofs.map(x=>x.provider),["supabase","github","github","cloudflare","cloudflare","cloudflare","cloudflare"]);assert.equal(s.traffic.version_id,BASE_VERSION);assert.equal(s.traffic.percentage,100);assert.equal(s.traffic.deployment_id,s.proofs[6].effectId);assert.equal(s.proofs[5].detail.versionId,s.proofs[3].effectId);assert.equal(s.proofs[6].detail.beforeDeploymentId,s.proofs[5].effectId);assert.equal(s.publicationEnabled,false);for(const stage of STAGES)assert.equal(o.run(stage).status,"ALREADY_CONFIRMED");assert.equal(o.inspect().proofs.length,7);});
 for(const db of ["journal","supabase","github","cloudflare"])assert.ok(readdirSync(d).includes(db+".sqlite"));
});
for(let n=0;n<STAGES.length;n++)for(const [fault,code] of [["after_intent",91],["after_provider",92],["after_ack",93],["after_readback",94]])test("process interruption "+STAGES[n]+" / "+fault,async t=>{
 const d=directory(t),stage=STAGES[n];await preceding(d,news,n);
 const crashed=await child(d,news,stage,fault);assert.equal(crashed.code,code,crashed.stderr);
 await use(d,news,o=>{
  const before=o.inspect(),r=o.reconcileOnly(stage);
  if(fault==="after_intent"||fault==="after_provider"){
   const reason=fault==="after_intent"?"NO_ACK_NO_EFFECT_PROVEN":"EFFECT_OBSERVED_WITHOUT_ACK";
   deny(r,reason);deny(o.run(stage),reason);if(n<STAGES.length-1)deny(o.run(STAGES[n+1]),"PREDECESSOR_NOT_CONFIRMED");
   const after=o.inspect();assert.equal(after.proofs.length,before.proofs.length);assert.equal(after.operations[n].state,"intent");assert.equal(after.operations.length,n+1);
  }else{
   assert.equal(r.status,"CONFIRMED");assert.equal(o.run(stage).status,"ALREADY_CONFIRMED");const after=o.inspect();assert.equal(after.proofs.length,n+1);assert.equal(after.operations[n].state,"confirmed");
  }
 });
});
test("future stage blocked with no local proposal",async t=>{const d=directory(t);await use(d,news,o=>{deny(o.run("fixture_upload"),"PREDECESSOR_NOT_CONFIRMED");assert.equal(o.inspect().operations.length,0);deny(o.reconcileOnly("proposal"),"NO_INTENT");});});
test("wrong module rejected before opening databases",async t=>{const d=directory(t),r=syntheticRequest(news);r.path="data_publications.json";await assert.rejects(open(d,r),/MODULE_NOT_IN_PILOT/);assert.deepEqual(readdirSync(d),[]);});
test("stale canonical head rejected before opening",async t=>{const d=directory(t),r=syntheticRequest(news);r.observedCanonicalHead="0".repeat(40);await assert.rejects(open(d,r),/STALE_CANONICAL_HEAD/);assert.deepEqual(readdirSync(d),[]);});
test("digest changed rejected before opening",async t=>{const d=directory(t),r=syntheticRequest(news);r.contentDigest="0".repeat(64);await assert.rejects(open(d,r),/CONTENT_DIGEST_MISMATCH/);assert.deepEqual(readdirSync(d),[]);});
test("exact plan binding rejects different module on reopened directory",async t=>{const d=directory(t);await preceding(d,news,1);await assert.rejects(open(d,syntheticRequest(events)),/PLAN_BINDING_MISMATCH/);await use(d,news,o=>assert.equal(o.inspect().proofs.length,1));});
test("exact plan binding rejects different version",async t=>{const d=directory(t);await preceding(d,news,1);const r=syntheticRequest(news);r.version=2;await assert.rejects(open(d,r),/PLAN_BINDING_MISMATCH/);});
test("two process claim race allows one effect only",async t=>{const d=directory(t);await use(d,news,o=>assert.equal(o.inspect().operations.length,0));const replies=await Promise.all([child(d,news,"proposal"),child(d,news,"proposal")]);assert.ok(replies.every(r=>r.code===0),JSON.stringify(replies));await use(d,news,o=>{const r=o.reconcileOnly("proposal");assert.ok(["CONFIRMED","ALREADY_CONFIRMED"].includes(r.status));assert.equal(o.inspect().proofs.length,1);});});
test("missing acknowledged provider effect freezes",async t=>{const d=directory(t);await preceding(d,news,2);modify(d,"github","DELETE FROM effects WHERE ordinal=1");await use(d,news,o=>deny(o.run("fixture_merge"),"ACKNOWLEDGED_EFFECT_MISSING"));});
test("provider key tampering freezes",async t=>{const d=directory(t);await preceding(d,news,2);modify(d,"github","UPDATE effects SET k=? WHERE ordinal=1","bad");await use(d,news,o=>deny(o.run("fixture_merge"),"PROVIDER_SEQUENCE_DRIFT"));});
test("provider proof tampering freezes",async t=>{const d=directory(t);await preceding(d,news,2);modify(d,"github","UPDATE effects SET proof=? WHERE ordinal=1","{}");await use(d,news,o=>deny(o.run("fixture_merge"),"PROVIDER_PROOF_MISMATCH"));});
test("journal acknowledgement tampering freezes",async t=>{const d=directory(t);await preceding(d,news,2);modify(d,"journal","UPDATE operations SET ack=? WHERE ordinal=1",JSON.stringify({effectId:"00000000-0000-4000-8000-000000000099"}));await use(d,news,o=>deny(o.run("fixture_merge"),"JOURNAL_ACK_MISMATCH"));});
test("journal confirmation tampering freezes",async t=>{const d=directory(t);await preceding(d,news,2);modify(d,"journal","UPDATE operations SET proof=? WHERE ordinal=1","{}");await use(d,news,o=>deny(o.run("fixture_merge"),"JOURNAL_PROOF_MISMATCH"));});
test("unknown traffic changes freeze promotion",async t=>{const d=directory(t);await preceding(d,news,5);modify(d,"cloudflare","UPDATE traffic SET percentage=50 WHERE id=1");await use(d,news,o=>deny(o.run("fixture_promote"),"TRAFFIC_DRIFT"));});
test("traffic drift after promotion freezes rollback",async t=>{const d=directory(t);await preceding(d,news,6);modify(d,"cloudflare","UPDATE traffic SET deployment_id=? WHERE id=1",BASE_DEPLOYMENT);await use(d,news,o=>deny(o.run("fixture_rollback"),"TRAFFIC_DRIFT"));});
test("future provider effect without intent freezes",async t=>{const d=directory(t);await preceding(d,news,1);modify(d,"github","INSERT INTO effects VALUES(?,?,?,?,?)",1,"draft_pr","bad","00000000-0000-4000-8000-000000000099","{}");await use(d,news,o=>deny(o.run("draft_pr"),"UNEXPECTED_PROVIDER_EFFECT"));});
test("ordinary journal events cannot be modified or deleted",async t=>{const d=directory(t);await preceding(d,news,1);assert.throws(()=>modify(d,"journal","UPDATE events SET event='bad' WHERE seq=1"),/append only/);assert.throws(()=>modify(d,"journal","DELETE FROM events WHERE seq=1"),/append only/);await use(d,news,o=>assert.equal(o.inspect().proofs.length,1));});
test("provider plan binding mismatch rejected on reopen",async t=>{const d=directory(t);await preceding(d,news,1);modify(d,"cloudflare","UPDATE binding SET plan_id='bad' WHERE id=1");await assert.rejects(open(d,syntheticRequest(news)),/PLAN_BINDING_MISMATCH/);});
test("restart after acknowledged upload continues to rollback",async t=>{const d=directory(t);await preceding(d,events,3);const a=await child(d,events,"fixture_upload","after_ack");assert.equal(a.code,93);await use(d,events,o=>assert.equal(o.reconcileOnly("fixture_upload").status,"CONFIRMED"));for(const stage of STAGES.slice(4))await use(d,events,o=>assert.equal(o.run(stage).status,"CONFIRMED"));await use(d,events,o=>assert.equal(o.inspect().traffic.version_id,BASE_VERSION));});
test("restart after acknowledged promotion reconciles then rolls back",async t=>{const d=directory(t);await preceding(d,news,5);const a=await child(d,news,"fixture_promote","after_readback");assert.equal(a.code,94);await use(d,news,o=>{assert.equal(o.reconcileOnly("fixture_promote").status,"CONFIRMED");assert.equal(o.run("fixture_rollback").status,"CONFIRMED");assert.equal(o.inspect().traffic.version_id,BASE_VERSION);});});
