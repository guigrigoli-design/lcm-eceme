"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {randomUUID,createHash}=require("node:crypto");
const {createGovernedSimulator}=require("../tools/content-review/simulate-approved.cjs");
const data=require("./fixtures/content-sandbox.json");

function fixture(t,type="news") {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-policy-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const actors=Object.fromEntries(["manager","author","reviewer","executor","reconciler","other"]
    .map(name=>[name,{userId:randomUUID(),sessionId:randomUUID(),role:"administrator",
      active:true,sessionValid:true,aal:"aal2"}]));
  const plan={path:"data_"+type+".json",baseSha:"a".repeat(40),content:JSON.stringify(data[type])};
  const digest=createHash("sha256").update(JSON.stringify(plan)).digest("hex");
  const p={...plan,id:randomUUID(),authorId:actors.author.userId,reviewerId:actors.reviewer.userId,
    decisionId:randomUUID(),approvedDigest:digest,status:"approved"};
  const state={time:1000,actors,p,digest,checks:0};
  const providers={readProposal:()=>p,verifySession:key=>actors[key],clock:()=>state.time,
    authorize:()=>true,authorizeReconciliation:()=>true,
    readHead:async()=>{await state.onHead?.(++state.checks);return plan.baseSha;},
    authorizeGovernance:g=>state.onPermit?state.onPermit(g):
      (g.action==="confirmApproval" || g.userId===actors.manager.userId)};
  const open=()=>{
    const sim=createGovernedSimulator(providers,dir);
    t.after(()=>sim.close());
    return sim;
  };
  const sim=open(),gov=sim.governance;
  const appoint=(who,role,more={})=>gov.appoint({bearer:"manager",subjectId:actors[who].userId,
    role,path:plan.path,starts:1000,ends:2000,...more});
  const confirm=(bearer="reviewer")=>gov.confirmApproval({bearer,id:p.id,digest});
  const run=(bearer="executor",instance=sim)=>instance.simulate({bearer,id:p.id,digest});
  const reconcile=(bearer="reconciler")=>sim.reconcile({bearer,digest,
    snapshot:sim.inspect(digest).snapshot,reason:"FAILURE_CONFIRMED"});
  async function prepare() {
    const approval=await appoint("reviewer","approve");
    const execution=await appoint("executor","simulate");
    await confirm();
    return {approval,execution};
  }
  return Object.assign(state,{sim,gov,open,appoint,prepare,run,reconcile,confirm});
}
for (const type of ["news","events"]) test("independent simulation: "+type,async t=>{
  const f=fixture(t,type);
  await f.prepare();
  f.sim.close();
  const next=f.open();
  assert.equal((await f.run("executor",next)).published,false);
  assert.equal(next.inspect(f.digest).status,"completed");
  await assert.rejects(f.run("executor",next),/DUPLICATE_OR_PENDING/);
});
test("specific authority and MFA required",async t=>{
  const f=fixture(t);
  await assert.rejects(f.appoint("reviewer","approve",{bearer:"other"}),/FORBIDDEN/);
  await assert.rejects(f.gov.audit({bearer:"other"}),/FORBIDDEN/);
  f.actors.manager.aal="aal1";
  await assert.rejects(f.appoint("reviewer","approve"),/FORBIDDEN/);
});
test("no self appointment or malformed scope",async t=>{
  const f=fixture(t);
  await assert.rejects(f.appoint("manager","approve"),/FORBIDDEN/);
  await assert.rejects(f.appoint("reviewer","admin"),/INVALID_REQUEST/);
  await assert.rejects(f.appoint("reviewer","approve",{path:"*"}),/INVALID_REQUEST/);
  await assert.rejects(f.appoint("reviewer","approve",{ends:1000}),/INVALID_REQUEST/);
});
test("overlapping appointments rejected; adjacent windows permitted",async t=>{
  const f=fixture(t);
  await f.appoint("reviewer","approve");
  await assert.rejects(f.appoint("reviewer","approve",{starts:1999,ends:3000}),/CONFLICT/);
  await f.appoint("reviewer","approve",{starts:2000,ends:3000});
});
test("scope is exact",async t=>{
  const f=fixture(t,"events");
  await f.appoint("reviewer","approve",{path:"data_news.json"});
  await assert.rejects(f.confirm(),/FORBIDDEN/);
});
test("start inclusive, end exclusive",async t=>{
  const f=fixture(t);
  await f.appoint("reviewer","approve",{starts:1100});
  await f.appoint("executor","simulate");
  await assert.rejects(f.confirm(),/FORBIDDEN/);
  f.time=1100;await f.confirm();
  f.time=2000;await assert.rejects(f.run(),/FORBIDDEN/);
  assert.deepEqual(f.sim.pending(),[]);
});
test("the recorded reviewer must confirm; no author self-review",async t=>{
  const f=fixture(t);
  await f.appoint("other","approve");
  await assert.rejects(f.confirm("other"),/FORBIDDEN/);
  f.p.reviewerId=f.p.authorId;
  await assert.rejects(f.confirm("author"),/INVALID_APPROVAL/);
});
test("an appointment alone cannot prove approval",async t=>{
  const f=fixture(t);
  await f.appoint("reviewer","approve");await f.appoint("executor","simulate");
  await assert.rejects(f.run(),/FORBIDDEN/);
  await f.confirm();
  f.p.decisionId=randomUUID();
  await assert.rejects(f.run(),/FORBIDDEN/);
});
for (const who of ["author","reviewer"]) test("execution conflict: "+who,async t=>{
  const f=fixture(t);await f.prepare();
  await f.appoint(who,"simulate");
  await assert.rejects(f.run(who),/FORBIDDEN/);
  assert.deepEqual(f.sim.history(f.digest),[]);
});
test("revocation cannot be undone by a fresh appointment",async t=>{
  const f=fixture(t),{approval}=await f.prepare();
  const second=f.open().governance;
  await second.revoke({bearer:"manager",id:approval});
  await assert.rejects(second.revoke({bearer:"manager",id:approval}),/CONFLICT/);
  await f.appoint("reviewer","approve");
  await assert.rejects(f.run(),/FORBIDDEN/);
  await assert.rejects(f.confirm(),/CONFLICT/);
  const events=await f.gov.audit({bearer:"manager"});
  assert.equal(events.length,3);
  assert.equal(events.find(e=>e.id===approval).revoked,1000);
  for (const actor of Object.values(f.actors)) {
    assert.ok(!JSON.stringify(events).includes(actor.userId));
    assert.ok(!JSON.stringify(events).includes(actor.sessionId));
  }
});
test("revocation mid-run, four-person separation and immutable reservation",async t=>{
  const f=fixture(t),{execution}=await f.prepare(),second=f.open().governance;
  f.onHead=async n=>{if(n===4)await second.revoke({bearer:"manager",id:execution});};
  await assert.rejects(f.run(),/RECONCILIATION_REQUIRED/);
  const report=f.sim.inspect(f.digest);
  assert.equal(report.status,"failed");
  assert.equal(report.lastEffect,"after_tree");
  await assert.rejects(f.reconcile(),/REVIEW_BLOCKED/);
  for(const who of ["author","reviewer","executor"]) {
    await f.appoint(who,"reconcile");
    await assert.rejects(f.reconcile(who),/REVIEW_BLOCKED/);
  }
  await f.appoint("reconciler","reconcile");
  assert.equal((await f.reconcile()).status,"reviewed");
  await f.appoint("executor","simulate");
  await assert.rejects(f.run(),/DUPLICATE_OR_PENDING/);
});
test("expiry during simulation and revocation before reconciliation",async t=>{
  const f=fixture(t);await f.prepare();
  f.onHead=n=>{if(n===3)f.time=2000;};
  await assert.rejects(f.run(),/RECONCILIATION_REQUIRED/);
  assert.equal(f.sim.inspect(f.digest).lastEffect,null);
  const id=await f.appoint("reconciler","reconcile",{starts:2000,ends:3000});
  await f.gov.revoke({bearer:"manager",id});
  await assert.rejects(f.reconcile(),/REVIEW_BLOCKED/);
});
test("session changes and provider errors fail closed",async t=>{
  const f=fixture(t);
  f.onPermit=()=>{f.actors.manager.sessionId=randomUUID();return true;};
  await assert.rejects(f.appoint("reviewer","approve"),/FORBIDDEN/);
  f.onPermit=()=>{throw Error("private");};
  await assert.rejects(f.appoint("reviewer","approve"),/^Error: PROVIDER_UNAVAILABLE$/);
  f.onPermit=null;
  assert.deepEqual(await f.gov.audit({bearer:"manager"}),[]);
});
test("two managers on separate connections cannot create overlapping authority",async t=>{
  const f=fixture(t),other=f.open();
  f.onPermit=g=>g.action==="appoint" || g.action==="audit";
  const request={role:"approve",subjectId:f.actors.reviewer.userId,path:f.p.path,starts:1000,ends:2000};
  const results=await Promise.allSettled([f.gov.appoint({...request,bearer:"manager"}),
    other.governance.appoint({...request,bearer:"other"})]);
  assert.equal(results.filter(x=>x.status==="fulfilled").length,1);
  assert.equal(results.find(x=>x.status==="rejected").reason.message,"CONFLICT");
  assert.equal((await f.gov.audit({bearer:"manager"})).length,1);
});
test("reviewer revoked before reservation blocks all effects",async t=>{
  const f=fixture(t),{approval}=await f.prepare(),second=f.open().governance;
  f.onHead=async n=>{if(n===2)await second.revoke({bearer:"manager",id:approval});};
  await assert.rejects(f.run(),/FORBIDDEN/);
  assert.deepEqual(f.sim.history(f.digest),[]);
});
test("changed proposal content cannot be confirmed",async t=>{
  const f=fixture(t);await f.appoint("reviewer","approve");
  f.p.content+=" ";
  await assert.rejects(f.confirm(),/INVALID_APPROVAL/);
});
