"use strict";
// Run with a trusted second checkout of the content sandbox. No credential or URL.
const assert=require("node:assert/strict");
const test=require("node:test");
const path=require("node:path"),fs=require("node:fs"),os=require("node:os");
const {fixture}=require("../fixtures/governance-local.cjs");
if(!process.argv[2])throw Error("Provide the local sandbox checkout");
const site=path.resolve(__dirname,"../../tools/content-review");
const sandbox=path.resolve(process.argv[2],"tools/content-review");
const scope=dir=>require(path.join(dir,"simulation-scope.cjs")).repository;
const engine=dir=>require(path.join(dir,"simulate-approved.cjs")).createGovernedSimulator;
const contract=dir=>require(path.join(dir,"approval-contract.cjs"));
assert.equal(scope(site),"guigrigoli-design/lcm-eceme");
assert.equal(scope(sandbox),"guigrigoli-design/lcm-content-sandbox");
test("same validation, adapter, governance, journal, reconciliation and retention",()=>{
  for(const name of ["approval-contract","editorial-simulation-local","simulation-governance",
    "local-simulation-journal","simulation-reconciliation","simulation-retention"]){
    const read=dir=>fs.readFileSync(path.join(dir,name+".cjs"),"utf8").replaceAll("\r\n","\n");
    assert.equal(read(site),read(sandbox),name);
  }
});
for(const category of ["news","events"])test(category+" has independent confirmations and journals",async t=>{
  const f=fixture(t,category);
  const p=f.p,other={...structuredClone(p),repository:scope(sandbox)};
  const key=(dir,row)=>contract(dir).verifyApproval(row,row.id,row.approvedDigest);
  const left=key(site,p),right=key(sandbox,other);
  assert.notEqual(left,right);
  assert.throws(()=>key(site,other),/INVALID_APPROVAL/);
  assert.throws(()=>key(sandbox,p),/INVALID_APPROVAL/);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"paired-review-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  let permission=left;
  const config={verifySession:key=>f.actors[key],readHead:()=>p.baseSha,readProposal:()=>other,
    authorize:g=>g.approval===permission&&g.userId===f.actors.executor.userId,
    authorizeGovernance:g=>g.userId===f.actors.manager.userId||g.userId===f.actors.reviewer.userId,
    clock:()=>f.time};
  const target=engine(sandbox)(config,dir);
  t.after(()=>target.close());
  const input={id:p.id,digest:p.approvedDigest};
  const run=()=>target.simulate({...input,bearer:"executor"});
  await f.prepare();
  for(const [who,role] of [["reviewer","approve"],["executor","simulate"]])
    await target.governance.appoint({bearer:"manager",subjectId:f.actors[who].userId,role,
      path:p.path,starts:1000,ends:2000});
  permission=right;
  await assert.rejects(run(),/FORBIDDEN/); // site confirmation is insufficient
  await target.governance.confirmApproval({...input,bearer:"reviewer"});
  permission=left;
  await assert.rejects(run(),/FORBIDDEN/); // wrong execution grant
  assert.deepEqual(target.history(f.digest),[]);
  permission=right;
  const a=await f.run(),b=await run();
  assert.deepEqual(a,b);
  assert.equal(a.published,false);
  assert.equal(a.stages.length,10);
  target.close();f.sim.close();
  assert.throws(()=>engine(sandbox)(config,f.dir),/JOURNAL_UNAVAILABLE/);
  assert.throws(()=>engine(site)(config,dir),/JOURNAL_UNAVAILABLE/);
  const reopened=engine(sandbox)(config,dir);
  try{
    assert.deepEqual(reopened.history(f.digest),a.stages);
    assert.deepEqual(f.open().history(f.digest),a.stages);
  }finally{reopened.close();}
});
