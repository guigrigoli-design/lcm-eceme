"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {mkdtempSync,rmSync}=require("node:fs"),{tmpdir}=require("node:os"),{join}=require("node:path");
const {generateKeyPairSync,sign,randomUUID}=require("node:crypto");
const {DatabaseSync}=require("node:sqlite");
const {TARGET,STEPS,FLAGS,hash,assessRuleset,validateEvidence,signaturePayload,createRehearsal}=require("./release-preflight.cjs");
const ID=n=>"00000000-0000-4000-8000-"+n.toString().padStart(12,"0");
const BASE="a".repeat(40),HEAD="b".repeat(40),MERGE="c".repeat(40),PROPOSAL="d".repeat(64),AUTHOR=ID(11),REVIEWER=ID(12),AUTHORITY=ID(13),OLD=ID(14),NEW=ID(15),ARTIFACT="e".repeat(64),OLD_ARTIFACT="f".repeat(64);
const lang=t=>({pt:t,en:t,es:t});
const original=[{title:lang("Notícia fictícia"),desc:lang("Descrição fictícia"),image:"brasao-lcm.png"}];
const revised=[{...original[0],title:lang("Título fictício alterado — NÃO PUBLICAR")}];
const raw=JSON.stringify(revised),canonical=JSON.stringify(revised,null,2)+"\n",plan=hash({path:"data_news.json",baseSha:BASE,content:canonical});
const repo={repository:TARGET.repository,repositoryId:TARGET.repositoryId},worker={worker:TARGET.worker,account:TARGET.account};
function rules(repository=TARGET.repository){return {source:repository,source_type:"Repository",target:"branch",enforcement:"active",conditions:{ref_name:{include:["~DEFAULT_BRANCH"],exclude:[]}},bypass_actors:[],rules:[{type:"deletion"},{type:"non_fast_forward"},{type:"pull_request",parameters:{required_approving_review_count:1,dismiss_stale_reviews_on_push:true,require_last_push_approval:true,required_review_thread_resolution:true}},{type:"required_status_checks",parameters:{strict_required_status_checks_policy:true,required_status_checks:[{context:"core",integration_id:15368},{context:"browser",integration_id:15368}]}}]};}
const checks=sha=>["core","browser"].map(name=>({name,sha,conclusion:"success",integrationId:15368}));
function fixture(stage="draft_pr"){
 const e={source:TARGET.environment,...repo,baseBranch:"main",...worker,proposal:{digest:PROPOSAL,state:"approved",draftId:ID(20),version:1,contentDigest:hash(raw),planDigest:plan,path:"data_news.json",baseSha:BASE,author:AUTHOR,reviewer:REVIEWER},draft:{id:ID(20),version:1,author:AUTHOR,path:"data_news.json",content:raw,archived:false},canonicalHead:BASE,canonicalSnapshot:{sha:BASE,rows:structuredClone(original),assets:["brasao-lcm.png"]},ruleset:rules(),negativeTests:{...repo,directPushDenied:true,appMergeDenied:true,otherRepositoryDenied:true}};
 if(stage==="draft_pr")return e;
 e.pr={...repo,number:4,baseBranch:"main",baseSha:BASE,headSha:HEAD,state:"open",draft:false,files:[{path:"data_news.json",status:"modified",contentDigest:hash(canonical)}],checks:checks(HEAD),reviews:[{actor:REVIEWER,headSha:HEAD,decision:"approved"}]};
 if(stage==="merge")return e;
 e.canonicalHead=MERGE;e.pr.state="merged";
 e.merged={...repo,prNumber:4,headSha:HEAD,previousSha:BASE,commitSha:MERGE,contentDigest:hash(canonical)};
 e.build={...repo,commitSha:MERGE,artifactDigest:ARTIFACT,checks:checks(MERGE),privatePreviewPassed:true};
 e.deployment={...worker,previousVersion:OLD,previousArtifactDigest:OLD_ARTIFACT,previousAvailable:true,candidateVersion:null,candidateArtifactDigest:null,trafficVersion:OLD,trafficPercent:100,regressionPassed:false,rollbackTestPassed:true};
 if(stage==="upload")return e;
 e.deployment.candidateVersion=NEW;e.deployment.candidateArtifactDigest=ARTIFACT;e.deployment.regressionPassed=true;
 if(stage==="rollback")e.deployment.trafficVersion=NEW;
 return e;
}
const keys=generateKeyPairSync("ed25519");
function harness(t,{authority=AUTHORITY,readEvidence}={}){
 const dir=mkdtempSync(join(tmpdir(),"lcm-03g18-")),filename=join(dir,"release.sqlite");
 const h={time:1800000000000,source:readEvidence??(({stage})=>fixture(stage)),filename,authority};
 h.open=()=>createRehearsal({mode:TARGET.environment,filename,authority,authorityPublicKey:keys.publicKey,readEvidence:x=>h.source(x),clock:()=>h.time});
 h.g=h.open();t.after(()=>{try{h.g.close();}catch{}rmSync(dir,{recursive:true,force:true});});
 h.sign=(p,over={})=>{
  const auth={kind:"lcm-synthetic-stage-authorization-v1",stage:p.manifest.stage,manifestDigest:p.manifestDigest,authority,nonce:randomUUID(),issuedAt:h.time,expiresAt:h.time+90000,...over};
  return {...auth,signature:sign(null,Buffer.from(signaturePayload(auth)),keys.privateKey).toString("base64url")};
 };
 h.step=async stage=>{const p=await h.g.prepare(PROPOSAL,stage);return h.g.confirm({proposalDigest:PROPOSAL,stage,authorization:h.sign(p)});};
 return h;
}
test("observed weak ruleset blocks independent review, last push approval and up-to-date branch",()=>{
 const r=rules("guigrigoli-design/lcm-eceme");r.rules[2].parameters.required_approving_review_count=0;r.rules[2].parameters.require_last_push_approval=false;r.rules[3].parameters.strict_required_status_checks_policy=false;
 assert.deepEqual(assessRuleset(r).blockers,["INDEPENDENT_GITHUB_APPROVAL_REQUIRED","LAST_PUSH_APPROVAL_REQUIRED","UP_TO_DATE_BRANCH_REQUIRED"]);
 assert.equal(assessRuleset(r).publicationEnabled,false);
});
test("matching policy is not proof of effective protections or publication",()=>{
 const r=assessRuleset(rules("guigrigoli-design/lcm-eceme"));assert.equal(r.status,"CANDIDATE_POLICY_MATCH");assert.equal(r.notProofOfEffectiveProtection,true);assert.equal(r.publicationEnabled,false);
});
for(const [name,mutate,block] of [
 ["disabled ruleset",r=>r.enforcement="disabled","ACTIVE_REPOSITORY_RULESET_REQUIRED"],
 ["bypass",r=>r.bypass_actors.push({actor_id:1}),"NO_BYPASS_REQUIRED"],
 ["branch exclusions",r=>r.conditions.ref_name.exclude=["refs/heads/main"],"DEFAULT_BRANCH_COVERAGE_UNCONFIRMED"],
 ["missing check",r=>r.rules[3].parameters.required_status_checks.pop(),"PINNED_REQUIRED_CHECKS_MISSING"],
 ["missing integration identity",r=>delete r.rules[3].parameters.required_status_checks[0].integration_id,"PINNED_REQUIRED_CHECKS_MISSING"],
 ["wrong integration identity",r=>r.rules[3].parameters.required_status_checks[0].integration_id=999,"PINNED_REQUIRED_CHECKS_MISSING"]
])test("ruleset: "+name,()=>{const r=rules("guigrigoli-design/lcm-eceme");mutate(r);assert.ok(assessRuleset(r).blockers.includes(block));});
test("full six-stage isolated signed rehearsal, all external effects disabled; re-open durable ledger",async t=>{
 const h=harness(t);let prior=null;
 for(const stage of STEPS){const result=await h.step(stage);assert.equal(result.priorReceipt,prior);assert.equal(result.kind,"synthetic-stage-rehearsed");for(const [k,v] of Object.entries(FLAGS))assert.equal(result[k],v);prior=result.receiptDigest;}
 h.g.close();h.g=h.open();assert.deepEqual(h.g.inspect(PROPOSAL).map(x=>x.stage),STEPS);
 await assert.rejects(h.step("draft_pr"),/STAGE_CONFLICT/);
 const db=new DatabaseSync(h.filename);try{assert.throws(()=>db.exec("delete from stage_receipts"),/append only/);assert.throws(()=>db.exec("update stage_receipts set stage='evil'"),/append only/);}finally{db.close();}
});
test("scope: actual institutional repository cannot be used even with synthetic flag",async()=>{
 const e=fixture();e.repository="guigrigoli-design/lcm-eceme";e.repositoryId=1137151282;
 await assert.rejects(validateEvidence(e,"draft_pr",PROPOSAL),/NOT_ISOLATED_FIXTURE/);
});
for(const [name,stage,mutate,error] of [
 ["wrong worker","draft_pr",e=>e.worker="lcm-eceme-prod",/NOT_ISOLATED_FIXTURE/],
 ["different account","draft_pr",e=>e.account="production",/NOT_ISOLATED_FIXTURE/],
 ["unapproved","draft_pr",e=>e.proposal.state="submitted",/EDITORIAL_APPROVAL_REQUIRED/],
 ["self review","draft_pr",e=>e.proposal.reviewer=e.proposal.author,/EDITORIAL_APPROVAL_REQUIRED/],
 ["archived approved proposal","draft_pr",e=>e.draft.archived=true,/STALE_OR_ARCHIVED_DRAFT/],
 ["stale version","draft_pr",e=>e.draft.version=2,/STALE_OR_ARCHIVED_DRAFT/],
 ["content changed","draft_pr",e=>e.draft.content+=" ",/STALE_OR_ARCHIVED_DRAFT/],
 ["plan mismatch","draft_pr",e=>e.proposal.planDigest="0".repeat(64),/PLAN_MISMATCH/],
 ["base drift","draft_pr",e=>e.canonicalHead=HEAD,/BASE_DRIFT/],
 ["snapshot mismatch","draft_pr",e=>e.canonicalSnapshot.sha=HEAD,/CANONICAL_SNAPSHOT_REQUIRED/],
 ["missing negative proof","draft_pr",e=>e.negativeTests.appMergeDenied=false,/NEGATIVE_TESTS_REQUIRED/],
 ["deletion of row (reuse existing canonical gate)","draft_pr",e=>{e.draft.content="[]";e.proposal.contentDigest=hash("[]");},/DELETE_NOT_SUPPORTED/],
 ["weak protections","draft_pr",e=>e.ruleset.rules[2].parameters.required_approving_review_count=0,/PROTECTION_POLICY_BLOCKED/],
 ["fork PR","merge",e=>e.pr.repository="different/repo",/PR_EVIDENCE_REQUIRED/],
 ["draft PR","merge",e=>e.pr.draft=true,/PR_EVIDENCE_REQUIRED/],
 ["extra file","merge",e=>e.pr.files.push({path:"worker.js",status:"modified",contentDigest:hash("x")}),/UNEXPECTED_DIFF/],
 ["failed check","merge",e=>e.pr.checks[0].conclusion="failure",/CHECKS_NOT_BOUND_TO_HEAD/],
 ["spoofed integration","merge",e=>e.pr.checks[0].integrationId=999,/CHECKS_NOT_BOUND_TO_HEAD/],
 ["wrong rollback observation","verify_rollback",e=>e.deployment.trafficVersion=NEW,/ROLLBACK_NOT_OBSERVED/],
 ["old checks","merge",e=>e.pr.checks[0].sha=BASE,/CHECKS_NOT_BOUND_TO_HEAD/],
 ["old review","merge",e=>e.pr.reviews[0].headSha=BASE,/GITHUB_REVIEW_REQUIRED/],
 ["author-only GitHub review","merge",e=>e.pr.reviews[0].actor=AUTHOR,/GITHUB_REVIEW_REQUIRED/],
 ["base moved after approval","merge",e=>e.canonicalHead=MERGE,/BASE_DRIFT_OR_PR_CLOSED/],
 ["merge not observed","upload",e=>e.pr.state="open",/MERGE_NOT_CONFIRMED/],
 ["merge wrong PR","upload",e=>e.merged.prNumber=5,/MERGE_EVIDENCE_REQUIRED/],
 ["unexpected merge contents","upload",e=>e.merged.contentDigest=hash("x"),/MERGE_EVIDENCE_REQUIRED/],
 ["build wrong commit","upload",e=>e.build.commitSha=BASE,/BUILD_EVIDENCE_REQUIRED/],
 ["no preview","upload",e=>e.build.privatePreviewPassed=false,/BUILD_EVIDENCE_REQUIRED/],
 ["missing previous version","upload",e=>e.deployment.previousAvailable=false,/ROLLBACK_NOT_AVAILABLE/],
 ["rollback not rehearsed","upload",e=>e.deployment.rollbackTestPassed=false,/ROLLBACK_NOT_AVAILABLE/],
 ["partial traffic","promote",e=>e.deployment.trafficPercent=50,/UNEXPECTED_TRAFFIC/],
 ["different artifact","promote",e=>e.deployment.candidateArtifactDigest=OLD_ARTIFACT,/CANDIDATE_NOT_VERIFIED/],
 ["regression failed","promote",e=>e.deployment.regressionPassed=false,/CANDIDATE_NOT_VERIFIED/],
 ["unexpected traffic at promotion","promote",e=>e.deployment.trafficVersion=NEW,/TRAFFIC_DRIFT/],
 ["rollback from wrong version","rollback",e=>e.deployment.trafficVersion=OLD,/ROLLBACK_TARGET_CONFLICT/]
])test(name,async()=>{const e=fixture(stage);mutate(e);await assert.rejects(validateEvidence(e,stage,PROPOSAL),error);});

test("formal authority is distinct from author and reviewer",async t=>{const h=harness(t,{authority:REVIEWER});await assert.rejects(h.g.prepare(PROPOSAL,"draft_pr"),/DISTINCT_AUTHORITY_REQUIRED/);});
test("no stage shortcut",async t=>{const h=harness(t);await assert.rejects(h.g.prepare(PROPOSAL,"promote"),/STAGE_CONFLICT/);});
test("expired authorization",async t=>{const h=harness(t);const p=await h.g.prepare(PROPOSAL,"draft_pr");const a=h.sign(p);h.time+=90000;await assert.rejects(h.g.confirm({proposalDigest:PROPOSAL,stage:"draft_pr",authorization:a}),/EXPIRED/);assert.equal(h.g.inspect(PROPOSAL).length,0);});
test("tampered authorization",async t=>{const h=harness(t);const p=await h.g.prepare(PROPOSAL,"draft_pr"),a=h.sign(p);a.signature="A".repeat(86);await assert.rejects(h.g.confirm({proposalDigest:PROPOSAL,stage:"draft_pr",authorization:a}),/INVALID_SIGNATURE/);});
test("wrong signed stage",async t=>{const h=harness(t);const p=await h.g.prepare(PROPOSAL,"draft_pr"),a=h.sign(p,{stage:"promote"});await assert.rejects(h.g.confirm({proposalDigest:PROPOSAL,stage:"draft_pr",authorization:a}),/INVALID_OR_EXPIRED/);});
test("new evidence after signing fails closed",async t=>{const h=harness(t);const p=await h.g.prepare(PROPOSAL,"draft_pr"),a=h.sign(p);h.source=({stage})=>{const e=fixture(stage);e.ruleset.rules[2].parameters.required_approving_review_count=2;return e;};await assert.rejects(h.g.confirm({proposalDigest:PROPOSAL,stage:"draft_pr",authorization:a}),/INVALID_OR_EXPIRED/);});
test("evidence changes between confirmation reads",async t=>{const h=harness(t);const p=await h.g.prepare(PROPOSAL,"draft_pr"),a=h.sign(p);let count=0;h.source=({stage})=>{const e=fixture(stage);if(++count===2)e.ruleset.rules[2].parameters.required_approving_review_count=2;return e;};await assert.rejects(h.g.confirm({proposalDigest:PROPOSAL,stage:"draft_pr",authorization:a}),/EVIDENCE_CHANGED/);});
test("two connections cannot repeat same stage",async t=>{
 const h=harness(t),other=h.open();t.after(()=>other.close());
 const p=await h.g.prepare(PROPOSAL,"draft_pr"),a=h.sign(p);
 const both=await Promise.allSettled([h.g.confirm({proposalDigest:PROPOSAL,stage:"draft_pr",authorization:a}),other.confirm({proposalDigest:PROPOSAL,stage:"draft_pr",authorization:a})]);
 assert.equal(both.filter(x=>x.status==="fulfilled").length,1);assert.equal(h.g.inspect(PROPOSAL).length,1);
});
test("nonce reuse across separate stages is denied",async t=>{const h=harness(t);const p=await h.g.prepare(PROPOSAL,"draft_pr"),a=h.sign(p);await h.g.confirm({proposalDigest:PROPOSAL,stage:"draft_pr",authorization:a});const next=await h.g.prepare(PROPOSAL,"merge");await assert.rejects(h.g.confirm({proposalDigest:PROPOSAL,stage:"merge",authorization:h.sign(next,{nonce:a.nonce})}),/AUTHORIZATION_REPLAY/);});
test("candidate previous version must match upload record",async t=>{const h=harness(t);for(const stage of ["draft_pr","merge","upload"])await h.step(stage);h.source=({stage})=>{const e=fixture(stage);e.deployment.previousVersion=ID(16);e.deployment.trafficVersion=ID(16);return e;};await assert.rejects(h.g.prepare(PROPOSAL,"promote"),/STAGE_EVIDENCE_CHANGED/);});
test("blocked reconfiguration to real environment",t=>{const h=harness(t);assert.throws(()=>createRehearsal({mode:"production",filename:h.filename,authority:AUTHORITY,authorityPublicKey:keys.publicKey,readEvidence:()=>fixture()}),/ISOLATED_CONFIGURATION_REQUIRED/);});
