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
    if (checks===3 && mode==="interrupt") process.exit(73);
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
    assert.deepEqual(await once(child(t,dir,p,"interrupt"),"exit"),[73,null]);
    const sim=open(dir,p);
    try {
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
