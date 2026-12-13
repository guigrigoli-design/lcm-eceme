"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {DatabaseSync}=require("node:sqlite");
const {fork}=require("node:child_process");
const {once}=require("node:events");
const {join}=require("node:path");
const {createHash}=require("node:crypto");
const {fixture}=require("./fixtures/governance-local.cjs");
const {createGovernedSimulator}=require("../tools/content-review/simulate-approved.cjs");
const day=86400000;
const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const report=sim=>sim.governance.retention({bearer:"manager"});
function read(f,fn) {
  const db=new DatabaseSync(join(f.dir,"governed.sqlite"),{readOnly:true});
  try {return fn(db);} finally {db.close();}
}
function original(f) {
  return read(f,db=>hash(["appointments","confirmations","assignments","approval_evidence_v1","simulation_events_v1","simulation_owners_v1"]
    .map(table=>db.prepare("SELECT * FROM "+table+" ORDER BY rowid").all())));
}
async function setup(t,type) {
  const f=fixture(t,type);
  f.time=Date.now();
  const window={starts:f.time,ends:f.time+10*day};
  const rule={archiveDays:1,reviewDays:3};
  f.holds={all:false,digests:[],appointments:[]};
  f.readPolicy=()=>({rules:{completed:rule,reviewed:rule,appointments:rule},holds:f.holds});
  await assert.rejects(f.confirm(),/FORBIDDEN/);
  f.approval=await f.appoint("reviewer","approve",window);
  f.execution=await f.appoint("executor","simulate",window);
  f.reconciliation=await f.appoint("reconciler","reconcile",window);
  await assert.rejects(f.run(),/FORBIDDEN/);
  await f.confirm();
  return f;
}

async function interruptible() {
  const [{dir,p,actors,time}]=await once(process,"message");
  let n=0;
  const sim=createGovernedSimulator({verifySession:k=>actors[k],readProposal:()=>p,clock:()=>time,
    authorizeGovernance:()=>false,authorize:g=>g.userId===actors.executor.userId,
    readHead:async()=>{
      if(++n===4) {
        const release=once(process,"message");
        process.send("before_commit");
        await release;
        process.exit(73);
      }
      return p.baseSha;
    }},dir);
  await sim.simulate({id:p.id,digest:p.approvedDigest,bearer:"executor"});
  process.exit(1);
}
if(process.send && process.argv[2]==="interrupt-governed") {
  interruptible().catch(()=>process.exit(2));
} else {
  for(const type of ["news","events"]) test("integrated interrupted lifecycle: "+type,{timeout:15000},async t=>{
    const f=await setup(t,type),d=f.digest;
    const child=fork(__filename,["interrupt-governed"],{execArgv:[]});
    t.after(()=>{if(child.exitCode===null && !child.signalCode)child.kill();});
    const exit=once(child,"exit"),ready=once(child,"message");
    child.send({dir:f.dir,p:f.p,actors:f.actors,time:f.time});
    assert.equal((await Promise.race([ready,exit]))[0],"before_commit");
    const active=f.sim.inspect(d);
    assert.equal(active.status,"active");
    assert.equal((await report(f.sim)).reasons.pending,1);
    await assert.rejects(f.run(),/DUPLICATE_OR_PENDING/);
    child.send("stop");
    assert.deepEqual(await exit,[73,null]);
    f.sim.close();
    const next=f.open(),seen=next.inspect(d);
    assert.equal(seen.status,"interrupted");
    assert.equal(seen.lastEffect,"after_tree");
    assert.deepEqual(next.history(d),["reserved","before_tree","after_tree","before_commit"]);
    assert.equal((await report(next)).counts.unresolved.preserve,1);
    const before=original(f);
    const decide=(who,snapshot=seen.snapshot)=>next.reconcile({digest:d,snapshot,
      reason:"INTERRUPTION_CONFIRMED",bearer:who});
    await assert.rejects(decide("reconciler",active.snapshot),/REVIEW_BLOCKED/);
    for(const who of ["author","reviewer","executor"]) await assert.rejects(decide(who),/REVIEW_BLOCKED/);
    assert.equal((await decide("reconciler")).status,"reviewed");
    await assert.rejects(decide("reconciler"),/REVIEW_BLOCKED/);
    next.close();
    const reopened=f.open();
    assert.equal(reopened.inspect(d).status,"reviewed");
    assert.deepEqual(reopened.pending(),[]);
    const rows=read(f,db=>db.prepare(`SELECT a.*,r.reviewer AS reconciler,c.appointment
      FROM assignments a JOIN simulation_reviews_v1 r USING(digest)
      JOIN reconciliation_assignments c USING(digest) WHERE a.digest=?`).get(d));
    for(const role of ["author","reviewer","executor","reconciler"])
      assert.equal(rows[role],hash(f.actors[role].userId));
    assert.deepEqual([rows.approval,rows.execution,rows.appointment],[f.approval,f.execution,f.reconciliation]);
    f.time=Date.now()+2*day;
    assert.equal((await report(reopened)).counts.reviewed.archiveCandidate,1);
    f.time+=2*day;
    f.holds.appointments=[f.reconciliation];
    assert.equal((await report(reopened)).counts.reviewed.preserve,1);
    f.holds.appointments=[];
    const final=await report(reopened);
    assert.equal(final.counts.reviewed.disposalReview,1);
    assert.equal(final.counts.appointments.preserve,3);
    assert.equal(final.destructiveActionsAllowed,false);
    await assert.rejects(f.run("executor",reopened),/DUPLICATE_OR_PENDING/);
    assert.equal(original(f),before);
  });
  test("completed control remains reserved after retention review",async t=>{
    const f=await setup(t,"events");
    const run=await f.run();
    assert.equal(run.published,false);
    const before=original(f);
    f.time+=5*day;
    assert.equal((await report(f.sim)).counts.completed.disposalReview,1);
    await assert.rejects(f.run(),/DUPLICATE_OR_PENDING/);
    assert.equal(original(f),before);
  });
  test("changed confirmation cannot be proposed for disposal",async t=>{
    const f=await setup(t,"news");
    await f.run();
    f.time+=5*day;
    const db=new DatabaseSync(join(f.dir,"governed.sqlite"));
    try {db.exec("UPDATE confirmations SET confirmed=confirmed+1");} finally {db.close();}
    const out=await report(f.sim);
    assert.equal(out.counts.completed.disposalReview,0);
    assert.equal(out.counts.unresolved.preserve,1);
  });

  for (const [name,mutation] of [
    ["legacy operation without evidence","ALTER TABLE approval_evidence_v1 RENAME TO legacy_evidence"],
    ["different confirmation for the same appointment",`
      INSERT INTO confirmations SELECT lower(hex(randomblob(32))),appointment,confirmed FROM confirmations;
      UPDATE approval_evidence_v1 SET binding=(SELECT binding FROM confirmations ORDER BY rowid DESC LIMIT 1)`],
    ["changed author","UPDATE assignments SET author=executor"]
  ]) test(name+" blocks review and disposal",async t=>{
    const f=await setup(t,"news");
    f.onHead=n=>{if(n===4)throw Error("synthetic interruption");};
    await assert.rejects(f.run(),/RECONCILIATION_REQUIRED/);
    const before=f.sim.history(f.digest);
    f.sim.close();
    const db=new DatabaseSync(join(f.dir,"governed.sqlite"));
    try {db.exec(mutation);} finally {db.close();}
    const sim=f.open();
    const snapshot=sim.inspect(f.digest).snapshot;
    await assert.rejects(sim.reconcile({bearer:"reconciler",digest:f.digest,snapshot,
      reason:"FAILURE_CONFIRMED"}),/REVIEW_BLOCKED/);
    f.time+=5*day;
    const out=await report(sim);
    assert.equal(out.reasons.missingEvidence,1);
    assert.equal(out.counts.unresolved.preserve,1);
    assert.deepEqual(sim.history(f.digest),before);
    await assert.rejects(f.run("executor",sim),/DUPLICATE_OR_PENDING/);
  });
  test("loss of evidence during execution blocks progress",async t=>{
    const f=await setup(t,"events");
    f.onHead=n=>{
      if(n!==4)return;
      const db=new DatabaseSync(join(f.dir,"governed.sqlite"));
      try {db.exec("UPDATE approval_evidence_v1 SET seal='invalid'");} finally {db.close();}
    };
    await assert.rejects(f.run(),/RECONCILIATION_REQUIRED/);
    assert.equal(f.sim.inspect(f.digest).lastEffect,"after_tree");
    assert.equal((await report(f.sim)).reasons.missingEvidence,1);
  });
}
