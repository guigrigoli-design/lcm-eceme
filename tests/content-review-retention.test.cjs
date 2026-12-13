"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {fixture}=require("./fixtures/governance-local.cjs");
const {DatabaseSync}=require("node:sqlite");
const {join}=require("node:path");
const fs=require("node:fs");
const day=86400000;
function setup(t) {
  const f=fixture(t);
  const rule={archiveDays:1,reviewDays:2};
  f.policy={holds:{all:false,digests:[],appointments:[]},
    rules:{completed:rule,reviewed:rule,appointments:rule}};
  f.readPolicy=()=>f.policy;
  f.report=(extra={})=>f.gov.retention({bearer:"manager",...extra});
  f.file=join(f.dir,"governed.sqlite");
  return f;
}
async function completed(t) {
  const f=setup(t);
  f.ids=await f.prepare();
  await f.run();
  f.time=Date.now()+5*day;
  return f;
}
test("report does not change any files or expose personal fields",async t=>{
  const f=await completed(t);
  const copy=()=>fs.readdirSync(f.dir).sort().map(name=>[name,fs.readFileSync(join(f.dir,name))]);
  const before=copy(),report=await f.report();
  assert.equal(report.kind,"retention-simulation");
  assert.equal(report.destructiveActionsAllowed,false);
  assert.equal(report.counts.completed.disposalReview,1);
  assert.equal(report.counts.confirmations.preserve,1);
  assert.equal(report.counts.appointments.preserve,2);
  assert.deepEqual(copy(),before);
  for(const value of [f.digest,f.p.id,f.p.content,f.ids.approval,...Object.values(f.actors).flatMap(a=>[a.userId,a.sessionId])])
    assert.ok(!JSON.stringify(report).includes(value));
});
test("missing rules and missing hold inventory never unlock records",async t=>{
  const f=await completed(t);
  delete f.policy.holds;
  assert.equal((await f.report()).reasons.holdsUnverified,1);
  f.policy={holds:{all:false,digests:[],appointments:[]},rules:{}};
  assert.equal((await f.report()).reasons.noRule,1);
});
for (const hold of ["all","digest","appointment"]) test("audit hold: "+hold,async t=>{
  const f=await completed(t);
  if (hold==="all") f.policy.holds.all=true;
  if (hold==="digest") f.policy.holds.digests.push(f.digest);
  if (hold==="appointment") f.policy.holds.appointments.push(f.ids.execution);
  const report=await f.report({holds:[],rules:{},asOf:0});
  assert.equal(report.counts.completed.preserve,1);
  assert.ok(report.reasons.auditHold>=1);
});
test("exact time boundaries on expired and revoked appointments",async t=>{
  const f=setup(t);
  const id=await f.appoint("reviewer","approve");
  await f.appoint("other","simulate");
  f.time=1500;
  await f.gov.revoke({bearer:"manager",id});
  f.time=1500+day;
  assert.equal((await f.report()).counts.appointments.archiveCandidate,1);
  f.time=2000+2*day;
  assert.equal((await f.report()).counts.appointments.disposalReview,2);
});
test("future, active and archive-only designations",async t=>{
  const f=setup(t);
  await f.appoint("reviewer","approve");
  await f.appoint("other","simulate",{starts:3000,ends:4000});
  assert.equal((await f.report()).reasons.activeOrScheduled,2);
  f.policy.rules.appointments={archiveDays:1};
  f.time=4000+100*day;
  assert.equal((await f.report()).counts.appointments.archiveCandidate,2);
});
test("active and unresolved runs preserved, review starts a new period",async t=>{
  const f=setup(t);await f.prepare();
  await f.appoint("reconciler","reconcile");
  let active;
  f.onHead=async n=>{if(n===3){active=await f.report();throw Error("synthetic");}};
  await assert.rejects(f.run(),/RECONCILIATION_REQUIRED/);
  assert.equal(active.reasons.pending,1);
  assert.equal((await f.report()).counts.unresolved.preserve,1);
  await f.reconcile();
  f.time=Date.now()+day+2000;
  assert.equal((await f.report()).counts.reviewed.archiveCandidate,1);
  assert.equal((await f.report()).counts.appointments.preserve,3);
});
test("wrong ordering, zero, fractions, unknown fields and incomplete hold sets rejected",async t=>{
  const f=setup(t);
  for(const rule of [{archiveDays:0},{archiveDays:1.5},{reviewDays:1},{archiveDays:1,reviewDays:1},{days:2}]) {
    f.policy.rules.completed=rule;
    await assert.rejects(f.report(),/INVALID_RETENTION_POLICY/);
  }
  f.policy={rules:{},holds:{all:false}};
  await assert.rejects(f.report(),/INVALID_RETENTION_POLICY/);
});
test("dedicated grant, MFA and session continuity required",async t=>{
  const f=setup(t);
  f.onPermit=g=>g.action==="audit";
  await assert.rejects(f.report(),/FORBIDDEN/);
  f.onPermit=null;f.actors.manager.aal="aal1";
  await assert.rejects(f.report(),/FORBIDDEN/);
  f.actors.manager.aal="aal2";
  f.readPolicy=()=>{f.actors.manager.sessionId=f.actors.other.sessionId;return f.policy;};
  await assert.rejects(f.report(),/FORBIDDEN/);
});
test("unavailable policy is redacted",async t=>{
  const f=setup(t);f.readPolicy=()=>{throw Error("private");};
  await assert.rejects(f.report(),/^Error: PROVIDER_UNAVAILABLE$/);
});
test("invalid time or broken sequence cannot qualify",async t=>{
  const f=await completed(t),db=new DatabaseSync(f.file);
  try {
    db.exec("UPDATE simulation_events_v1 SET recorded_at='bad' WHERE seq=1");
    assert.equal((await f.report()).reasons.invalidDate,1);
    db.exec("UPDATE simulation_events_v1 SET stage='bad' WHERE seq=2");
    assert.equal((await f.report()).reasons.inconsistent,1);
  } finally {db.close();}
});
test("missing marker after reconciliation preserves the operation",async t=>{
  const f=setup(t);
  await f.prepare();
  await f.appoint("reconciler","reconcile");
  f.onHead=n=>{if(n===3)throw Error("synthetic");};
  await assert.rejects(f.run(),/RECONCILIATION_REQUIRED/);
  await f.reconcile();
  f.time=Date.now()+5*day;
  const marker=fs.readdirSync(f.dir).find(name=>name.startsWith("run-"));
  fs.renameSync(join(f.dir,marker),join(f.dir,"offline.sqlite"));
  const report=await f.report();
  assert.equal(report.reasons.missingEvidence,1);
  assert.equal(report.counts.reviewed.disposalReview,0);
  assert.equal(report.counts.unresolved.preserve,1);
});
