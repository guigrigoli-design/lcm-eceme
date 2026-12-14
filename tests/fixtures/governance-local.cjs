"use strict";
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {randomUUID,createHash}=require("node:crypto");
const {createGovernedSimulator}=require("../../tools/content-review/simulate-approved.cjs");
const data=require("./content-sandbox.json");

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
  p.repository=require("../../tools/content-review/simulation-scope.cjs").repository;
  const draftId=randomUUID(),version=1,lifecycleRevision=0;
  const contentDigest=createHash("sha256").update(p.content).digest("hex");
  const evidenceHash=createHash("sha256").update(["lcm-review-decision-v1",p.id,"editorial",draftId,
    version,lifecycleRevision,p.baseSha,contentDigest,p.reviewerId].join("|")).digest("hex");
  p.review={kind:"editorial",draftId,version,lifecycleRevision,contentDigest,evidenceHash,reasonCode:"verified_content"};
  const state={dir,time:1000,actors,p,digest,checks:0};
  const providers={readRetentionPolicy:()=>state.readPolicy(),readProposal:()=>p,verifySession:key=>actors[key],clock:()=>state.time,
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
module.exports={fixture};
