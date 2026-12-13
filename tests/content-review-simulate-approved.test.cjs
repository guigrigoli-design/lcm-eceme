"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {createHash,randomUUID} = require("node:crypto");
const {createSimulator} = require("../tools/content-review/simulate-approved.cjs");
const data = require("./fixtures/content-sandbox.json");
function setup(type="news", content=JSON.stringify(data[type]), overrides={}) {
  const id=randomUUID(), baseSha="a".repeat(40), path="data_"+type+".json";
  const digest=createHash("sha256").update(JSON.stringify({path,baseSha,content})).digest("hex");
  const proposal={id,baseSha,path,content,approvedDigest:digest,status:"approved",
    authorId:randomUUID(),reviewerId:randomUUID(),decisionId:randomUUID()};
  const actor={userId:randomUUID(),sessionId:randomUUID(),active:true,sessionValid:true,
    role:"administrator",aal:"aal2"};
  const state={proposal,actor,head:baseSha,allowed:true,checks:0};
  const sim=createSimulator({readProposal:()=>proposal,verifySession:()=>actor,readHead:()=>state.head,
    authorize:g=>{
      assert.equal(g.action,"simulate");
      assert.equal(g.digest,digest);
      assert.equal(g.userId,actor.userId);
      state.onCheck?.(++state.checks);
      return state.allowed;
    }, ...overrides});
  return Object.assign(state,{run:()=>sim.simulate({id,bearer:"synthetic",digest}),
    log:()=>sim.history(digest)});
}
for(const type of ["news","events"]) test(type,async()=>{
  const f=setup(type), before=structuredClone(f.proposal);
  const result=await f.run();
  assert.equal(result.kind,"simulation-only");
  assert.equal(result.published,false);
  assert.deepEqual(f.log(),["reserved","before_tree","after_tree","before_commit","after_commit",
    "before_ref","after_ref","before_pr","after_pr","completed"]);
  assert.deepEqual(f.proposal,before);
  assert.ok(!JSON.stringify(result).includes(f.actor.userId));
  assert.ok(!("content" in result || "prNumber" in result));
});
for(const [name,change] of Object.entries({
  pending:f=>f.proposal.status="pending",returned:f=>f.proposal.status="returned",
  rejected:f=>f.proposal.status="rejected",self:f=>f.proposal.reviewerId=f.proposal.authorId,
  tamper:f=>f.proposal.content+=" ",approval:f=>f.proposal.approvedDigest="f".repeat(64),
  head:f=>f.head="b".repeat(40),permission:f=>f.allowed="true",
  session:f=>f.actor.sessionValid=false,mfa:f=>f.actor.aal="aal1",
  inactive:f=>f.actor.active=false,role:f=>f.actor.role="reader"
})) test(name,async()=>{
  const f=setup(); change(f); await assert.rejects(f.run(),/INVALID_APPROVAL|INTEGRITY|STALE_BASE|FORBIDDEN/);
  assert.deepEqual(f.log(),[]);
});
test("invalid schema",async()=>await assert.rejects(setup("news","{}").run(),/INVALID_PLAN/));
test("unsupported path",async()=>await assert.rejects(setup("other","[]").run(),/INVALID_PLAN/));
for(const [name,change] of Object.entries({revoked:f=>f.allowed=false,
  decision:f=>f.proposal.decisionId=randomUUID(), drift:f=>f.head="c".repeat(40),
  switch:f=>f.actor.sessionId=randomUUID()})) test(name,async()=>{
  const f=setup(); f.onCheck=n=>{if(n===4)change(f);};
  await assert.rejects(f.run(),/RECONCILIATION_REQUIRED/);
  assert.ok(!f.log().includes("after_commit"));
  assert.match(f.log().at(-1),/^reconciliation_required_/);
});
test("concurrent reservation and replay",async()=>{
  const f=setup(),r=await Promise.allSettled([f.run(),f.run()]);
  assert.equal(r.filter(x=>x.status==="fulfilled").length,1);
  await assert.rejects(f.run(),/DUPLICATE_OR_PENDING/);
  assert.equal(f.log().filter(x=>x==="completed").length,1);
});

for (const provider of ["readProposal","verifySession","authorize","readHead"]) {
  test("redact provider failure: "+provider, async()=>{
    const f=setup("news",undefined,{[provider]:async()=>{throw Error("private synthetic details");}});
    await assert.rejects(f.run(),e=>e.message==="PROVIDER_UNAVAILABLE" && !e.cause);
    assert.deepEqual(f.log(),[]);
  });
}
for (const [index,stage] of ["tree","commit","ref","pr","complete"].entries()) {
  test("authorization unavailable before "+stage, async()=>{
    const f=setup();
    f.onCheck=n=>{if(n===4+index)throw Error("synthetic outage");};
    await assert.rejects(f.run(),/RECONCILIATION_REQUIRED/);
    const log=f.log();
    assert.equal(log.at(-1),"reconciliation_required_"+(stage==="complete"?"pr":stage));
    assert.equal(log.filter(s=>s.startsWith("after_")).length,index);
    assert.ok(!log.includes("completed"));
    f.onCheck=null;
    await assert.rejects(f.run(),/DUPLICATE_OR_PENDING/);
    assert.deepEqual(f.log(),log);
  });
}
test("returned stages and history cannot change the reservation",async()=>{
  const f=setup(), result=await f.run();
  result.stages.length=0;
  f.log().length=0;
  assert.equal(f.log().at(-1),"completed");
  await assert.rejects(f.run(),/DUPLICATE_OR_PENDING/);
});
