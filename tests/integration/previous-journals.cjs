"use strict";
// Compare synthetic journals using trusted local checkouts of the indicated revisions.
const {test}=require("node:test"),a=require("node:assert/strict"),{DatabaseSync}=require("node:sqlite");
const path=require("node:path"),fs=require("node:fs"),os=require("node:os");
const {fixture}=require('../fixtures/governance-local.cjs');
if(process.argv.length!==5)throw Error('Provide current sandbox, previous site and previous sandbox directories');
const roots={site:path.resolve(__dirname,'../..'),box:path.resolve(process.argv[2])};
const previous={site:path.resolve(process.argv[3]),box:path.resolve(process.argv[4])};
for(const k of ["site","box"])for(const interrupted of [false,true])test(k+" previous journal "+(interrupted?"failed":"completed"),async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"legacy6-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,"governed.sqlite");
  const f=fixture(t),p=structuredClone(f.p);
  if(k==="site")delete p.review;
  delete p.repository;
  let n=0;
  const config={verifySession:key=>f.actors[key],clock:()=>1000,readProposal:()=>p,authorize:()=>true,authorizeGovernance:()=>true,authorizeReconciliation:()=>true,readHead:()=>{if(interrupted&&++n===4)throw Error("unavailable");return p.baseSha;}};
  const run=sim=>sim.simulate({bearer:"executor",digest:f.digest,id:p.id});
  const old=require(path.join(previous[k],'tools/content-review/simulate-approved.cjs')).createGovernedSimulator(config,dir);
  for (const [who,role] of [["reviewer","approve"],["executor","simulate"],["reconciler","reconcile"]])
    await old.governance.appoint({bearer:"manager",subjectId:f.actors[who].userId,role,path:p.path,starts:1000,ends:2000});
  const input={id:p.id,digest:f.digest,bearer:"reviewer"};
  await old.governance.confirmApproval(input);
  if(interrupted)await a.rejects(run(old),/RECONCILIATION_REQUIRED/);else await run(old);
  const before=old.history(f.digest),report=old.inspect(f.digest);
  old.close();
  const read=()=>{const db=new DatabaseSync(file,{readOnly:true});try{return ['assignments','simulation_events_v1','approval_evidence_v1','confirmations','appointments'].map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());}finally{db.close()}};
  const records=read();
  const root=path.join(roots[k],'tools/content-review');
  const repository=require(root+'/simulation-scope.cjs').repository;
  const current=require(root+'/simulate-approved.cjs').createGovernedSimulator({...config,readProposal:()=>({...f.p,repository})},dir);
  try{
    a.deepEqual(current.history(f.digest),before);a.deepEqual(current.inspect(f.digest),report);
    await a.rejects(run(current),/FORBIDDEN/);
    a.deepEqual(read(),records);
    if(interrupted)a.equal((await current.reconcile({bearer:"reconciler",digest:f.digest,snapshot:report.snapshot,reason:"FAILURE_CONFIRMED"})).status,"reviewed");
    a.deepEqual(read(),records);
    await current.governance.confirmApproval(input);
    await a.rejects(run(current),/DUPLICATE_OR_PENDING/);
    a.deepEqual(current.history(f.digest),before);
  }finally{current.close()}
})
