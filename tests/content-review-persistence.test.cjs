"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {createHash,randomUUID}=require("node:crypto");
const {fork}=require("node:child_process");
const {once}=require("node:events");
const fs=require("node:fs"), os=require("node:os"), path=require("node:path");
const {createPersistentSimulator}=require("../tools/content-review/simulate-approved.cjs");
const data=require("./fixtures/content-sandbox.json");

function fixture(type="news") {
  const plan={path:"data_"+type+".json",baseSha:"a".repeat(40),content:JSON.stringify(data[type])};
  const approvedDigest=createHash("sha256").update(JSON.stringify(plan)).digest("hex");
  return {...plan,id:randomUUID(),authorId:randomUUID(),reviewerId:randomUUID(),
    decisionId:randomUUID(),approvedDigest,status:"approved"};
}
function open(dir,p,options={}) {
  const actor={userId:randomUUID(),sessionId:randomUUID(),role:"administrator",
    active:true,sessionValid:true,aal:"aal2"};
  const sim=createPersistentSimulator({verifySession:()=>actor,readProposal:()=>p,
    readHead:()=>p.baseSha,authorize:()=>true,...options},dir);
  return {...sim,run:()=>sim.simulate({id:p.id,digest:p.approvedDigest,bearer:"synthetic-token"})};
}
function directory(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-simulation-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
function child(t,dir,p,mode) {
  const proc=fork(__filename,[mode,dir,JSON.stringify(p)],{execArgv:[]});
  t.after(()=>{if(proc.exitCode===null && !proc.signalCode)proc.kill();});
  return proc;
}
async function worker(mode,dir,p) {
  let checks=0;
  const sim=open(dir,p,{readHead:async()=>{
    checks++;
    if (checks===2 && mode==="race") {
      const release=once(process,"message");
      process.send("ready");
      await release;
    }
    if (checks===3 && mode==="interrupt") {
      const release=once(process,"message");
      process.send("running");
      await release;
      process.exit(73);
    }
    return p.baseSha;
  }});
  try { await sim.run(); process.exitCode=0; }
  catch(e) { process.exitCode=e.message==="DUPLICATE_OR_PENDING"?42:1; }
  finally { sim.close(); process.disconnect(); }
}
if (process.send && ["race","interrupt"].includes(process.argv[2])) {
  worker(process.argv[2],process.argv[3],JSON.parse(process.argv[4])).catch(()=>process.exit(1));
} else {
  test("two processes synchronized before reservation yield exactly one winner",{timeout:15000},async t=>{
    const dir=directory(t),p=fixture();
    const pair=[child(t,dir,p,"race"),child(t,dir,p,"race")];
    const exits=pair.map(proc=>once(proc,"exit"));
    const ready=await Promise.all(pair.map(proc=>once(proc,"message")));
    assert.deepEqual(ready.map(([message])=>message),["ready","ready"]);
    pair.forEach(proc=>proc.send("start"));
    assert.deepEqual((await Promise.all(exits)).map(x=>x[0]).sort((a,b)=>a-b),[0,42]);
    const sim=open(dir,p);
    try {
      const log=sim.history(p.approvedDigest);
      assert.equal(log.length,10);
      assert.equal(log.at(-1),"completed");
      await assert.rejects(sim.run(),/DUPLICATE_OR_PENDING/);
    } finally {sim.close();}
  });
  test("process exit after reservation preserves incomplete history and blocks replay",{timeout:15000},async t=>{
    const dir=directory(t),p=fixture();
    const proc=child(t,dir,p,"interrupt"), exit=once(proc,"exit");
    assert.equal((await once(proc,"message"))[0],"running");
    const reviewer=review(dir,p);
    try {
      const running=reviewer.inspect(p.approvedDigest);
      assert.equal(running.status,"active");
      await assert.rejects(reviewer.reconcile(request(running)),/REVIEW_BLOCKED/);
      await assert.rejects(reviewer.run(),/DUPLICATE_OR_PENDING/);
      assert.equal(reviewer.inspect(p.approvedDigest).status,"active");
      proc.send("exit");
      assert.deepEqual(await exit,[73,null]);
      const report=reviewer.inspect(p.approvedDigest);
      assert.equal(report.status,"interrupted");
      assert.notEqual(running.snapshot,report.snapshot);
      await assert.rejects(reviewer.reconcile(request(running)),/REVIEW_BLOCKED/);
      assert.equal(report.lastStage,"before_tree");
      assert.equal(report.lastEffect,null);
      assert.deepEqual(reviewer.pending(),[p.approvedDigest]);
      assert.equal((await reviewer.reconcile(request(report))).status,"reviewed");
      assert.deepEqual(reviewer.pending(),[]);
    } finally {reviewer.close();}
    const sim=open(dir,p);
    try {
      assert.equal(sim.inspect(p.approvedDigest).status,"reviewed");
      assert.deepEqual(sim.history(p.approvedDigest),["reserved","before_tree"]);
      await assert.rejects(sim.run(),/DUPLICATE_OR_PENDING/);
    } finally {sim.close();}
  });
  test("reconciliation survives reopening",async t=>{
    const dir=directory(t),p=fixture();
    let checks=0;
    const sim=open(dir,p,{authorize:()=>++checks<5});
    try { await assert.rejects(sim.run(),/RECONCILIATION_REQUIRED/); } finally {sim.close();}
    const next=open(dir,p);
    try {
      assert.equal(next.history(p.approvedDigest).at(-1),"reconciliation_required_commit");
      await assert.rejects(next.run(),/DUPLICATE_OR_PENDING/);
    } finally {next.close();}
  });
  test("independent digests and no proposal text or tokens on disk",async t=>{
    const dir=directory(t),a=fixture(),b=fixture("events");
    for (const p of [a,b]) {
      const sim=open(dir,p);
      try {assert.deepEqual((await sim.run()).stages,sim.history(p.approvedDigest));}
      finally {sim.close();}
    }
    const bytes=fs.readFileSync(path.join(dir,"simulation.sqlite"));
    for (const p of [a,b]) {
      assert.ok(bytes.includes(p.approvedDigest));
      for (const value of [p.authorId,p.id,p.reviewerId,p.decisionId,p.content,"synthetic-token"])
        assert.ok(!bytes.includes(value));
    }
  });
  test("rejection before reservation leaves no trace",async t=>{
    const dir=directory(t),p=fixture(),sim=open(dir,p,{authorize:()=>false});
    try {
      await assert.rejects(sim.run(),/FORBIDDEN/);
      assert.deepEqual(sim.history(p.approvedDigest),[]);
    } finally {sim.close();}
  });
  test("closed journal cannot fall back to memory",async t=>{
    const sim=open(directory(t),fixture());
    sim.close(); sim.close();
    await assert.rejects(sim.run(),/^Error: JOURNAL_UNAVAILABLE$/);
  });
  test("missing or relative directory fails closed",()=>{
    for (const dir of [undefined,"",":memory:","relative"]) assert.throws(()=>open(dir,fixture()),/JOURNAL_UNAVAILABLE/);
  });
  test("corrupt file is neither replaced nor ignored",t=>{
    const dir=directory(t),file=path.join(dir,"simulation.sqlite");
    fs.writeFileSync(file,"synthetic invalid database");
    assert.throws(()=>open(dir,fixture()),/^Error: JOURNAL_UNAVAILABLE$/);
    assert.equal(fs.readFileSync(file,"utf8"),"synthetic invalid database");
  });
}

function review(dir,p,extra={}) {
  return open(dir,p,{authorizeReconciliation:g=>g.action==="reconcile" && g.digest===p.approvedDigest,...extra});
}
function request({digest,snapshot,status}) {
  return {digest,snapshot,bearer:"review-token",
    reason:status==="failed"?"FAILURE_CONFIRMED":"INTERRUPTION_CONFIRMED"};
}
async function failedRun(dir,p,extra={}) {
  let n=0;
  const writer=open(dir,p,{authorize:()=>++n<5,...extra});
  try { await assert.rejects(writer.run(),/RECONCILIATION_REQUIRED/); }
  finally {writer.close();}
}
if (!process.send || !["race","interrupt"].includes(process.argv[2])) {
  test("two reviewers cannot record competing decisions",async t=>{
    const dir=directory(t),p=fixture(),d=p.approvedDigest;
    await failedRun(dir,p);
    const a=review(dir,p), b=review(dir,p);
    try {
      const report=a.inspect(d),before=a.history(d);
      assert.equal(report.status,"failed");
      assert.equal(report.lastEffect,"after_tree");
      assert.equal(report.lastStage,"reconciliation_required_commit");
      const result=await Promise.allSettled([a.reconcile(request(report)),b.reconcile(request(report))]);
      assert.equal(result.filter(x=>x.status==="fulfilled").length,1);
      assert.equal(result.find(x=>x.status==="rejected").reason.message,"REVIEW_BLOCKED");
      assert.equal(b.inspect(d).reason,"FAILURE_CONFIRMED");
      assert.equal(b.inspect(d).replayAllowed,false);
      assert.deepEqual(a.history(d),before);
      await assert.rejects(b.run(),/DUPLICATE_OR_PENDING/);
    } finally {a.close();b.close();}
  });
  test("completed and missing runs are ineligible",async t=>{
    const dir=directory(t),p=fixture(),sim=review(dir,p),d=p.approvedDigest;
    try {
      assert.equal(sim.inspect(d).status,"missing");
      await sim.run();
      assert.equal(sim.inspect(d).status,"completed");
      await assert.rejects(sim.reconcile(request(sim.inspect(d))),/REVIEW_BLOCKED/);
      assert.deepEqual(sim.pending(),[]);
    } finally {sim.close();}
  });
  test("same executor cannot reconcile their simulation",async t=>{
    const dir=directory(t),p=fixture(),actor={userId:randomUUID(),sessionId:randomUUID(),
      active:true,sessionValid:true,role:"administrator",aal:"aal2"};
    await failedRun(dir,p,{verifySession:()=>actor});
    const sim=review(dir,p,{verifySession:()=>({...actor,sessionId:"00000000-0000-4000-8000-000000000001"})});
    try {await assert.rejects(sim.reconcile(request(sim.inspect(p.approvedDigest))),/REVIEW_BLOCKED/);}
    finally {sim.close();}
  });
  for (const [name,provider] of Object.entries({
    absent:undefined,denied:()=>false,ambiguous:()=>"true",outage:()=>{throw Error("private");}
  })) test("specific reconciliation authorization: "+name,async t=>{
    const dir=directory(t),p=fixture();
    await failedRun(dir,p);
    const sim=review(dir,p,{authorizeReconciliation:provider});
    try {
      await assert.rejects(sim.reconcile(request(sim.inspect(p.approvedDigest))),
        name==="outage"?/PROVIDER_UNAVAILABLE/:/FORBIDDEN/);
      assert.deepEqual(sim.pending(),[p.approvedDigest]);
    } finally {sim.close();}
  });
  test("changed session during approval",async t=>{
    const dir=directory(t),p=fixture(),userId=randomUUID();
    await failedRun(dir,p);
    const sim=review(dir,p,{verifySession:()=>({userId,sessionId:randomUUID(),
      active:true,sessionValid:true,role:"administrator",aal:"aal2"})});
    try {await assert.rejects(sim.reconcile(request(sim.inspect(p.approvedDigest))),/FORBIDDEN/);}
    finally {sim.close();}
  });
  test("stale snapshot, inappropriate and free-text reasons are rejected",async t=>{
    const dir=directory(t),p=fixture();
    await failedRun(dir,p);
    const sim=review(dir,p);
    try {
      const r=request(sim.inspect(p.approvedDigest));
      await assert.rejects(sim.reconcile({...r,snapshot:"0".repeat(64)}),/REVIEW_BLOCKED/);
      await assert.rejects(sim.reconcile({...r,reason:"INTERRUPTION_CONFIRMED"}),/REVIEW_BLOCKED/);
      await assert.rejects(sim.reconcile({...r,reason:"free text"}),/INVALID_REQUEST/);
      assert.equal(sim.inspect(p.approvedDigest).status,"failed");
    } finally {sim.close();}
  });
  test("legacy reservations and broken sequences fail closed",async t=>{
    const dir=directory(t),p=fixture(),sim=review(dir,p),d=p.approvedDigest;
    const {DatabaseSync}=require("node:sqlite"),db=new DatabaseSync(path.join(dir,"simulation.sqlite"));
    try {
      const add=db.prepare("INSERT INTO simulation_events_v1(digest,seq,stage) VALUES (?,?,?)");
      add.run(d,0,"reserved");
      assert.equal(sim.inspect(d).status,"unknown");
      await assert.rejects(sim.reconcile(request(sim.inspect(d))),/REVIEW_BLOCKED/);
      add.run(d,3,"before_commit");
      assert.equal(sim.inspect(d).status,"invalid");
      await assert.rejects(sim.reconcile(request(sim.inspect(d))),/REVIEW_BLOCKED/);
    } finally {db.close();sim.close();}
  });

  test("missing lock file never proves interruption",async t=>{
    const dir=directory(t),p=fixture();
    await failedRun(dir,p);
    const sim=review(dir,p);
    try {
      const r=request(sim.inspect(p.approvedDigest));
      const marker=fs.readdirSync(dir).find(name=>name.startsWith("run-"));
      fs.renameSync(path.join(dir,marker),path.join(dir,"unavailable.sqlite"));
      assert.equal(sim.inspect(p.approvedDigest).status,"unknown");
      await assert.rejects(sim.reconcile(r),/REVIEW_BLOCKED/);
      await assert.rejects(sim.run(),/DUPLICATE_OR_PENDING/);
    } finally {sim.close();}
  });
  test("insufficient MFA cannot authorize reconciliation",async t=>{
    const dir=directory(t),p=fixture();
    await failedRun(dir,p);
    const sim=review(dir,p,{verifySession:()=>({userId:randomUUID(),sessionId:randomUUID(),
      active:true,sessionValid:true,role:"administrator",aal:"aal1"})});
    try {await assert.rejects(sim.reconcile(request(sim.inspect(p.approvedDigest))),/FORBIDDEN/);}
    finally {sim.close();}
  });
}
