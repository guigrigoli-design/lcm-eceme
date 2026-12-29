"use strict";
// 03G.18A: synthetic release rehearsal and read-only policy assessment.
// No network, GitHub/Cloudflare client, production actor, credential, or effect API.
const {createHash,createPublicKey,verify}=require("node:crypto");
const {DatabaseSync}=require("node:sqlite");
const {isAbsolute}=require("node:path");
const {validate}=require("../js/content-safety.js");
const {createReviewGate}=require("../tools/content-review/gate.cjs");
const sha=/^[a-f0-9]{40}$/, dig=/^[a-f0-9]{64}$/, uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const has=(x,re)=>typeof x==="string"&&re.test(x);
const exact=(o,keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const hash=x=>createHash("sha256").update(typeof x==="string"?x:JSON.stringify(x)).digest("hex");
const fail=code=>{const e=new Error(code);e.code=code;throw e;};
const requireThat=(condition,code)=>{if(!condition)fail(code);};
const PATHS=Object.freeze({"data_news.json":"news","data_events.json":"events"});
const STEPS=Object.freeze(["draft_pr","merge","upload","promote","rollback","verify_rollback"]);
const TARGET=Object.freeze({environment:"synthetic-rehearsal",repository:"lcm-fixture/isolated-release",repositoryId:900000001,baseBranch:"main",worker:"lcm-fixture-release",account:"fixture-account-only"});
const FLAGS=Object.freeze({synthetic:true,githubWriteEnabled:false,mergeEnabled:false,uploadEnabled:false,promotionEnabled:false,rollbackEnabled:false,publicationEnabled:false});
const CHECKS=Object.freeze(["core","browser"]);
const CHECK_INTEGRATION=15368;
const CURRENT_REAL_REPO="guigrigoli-design/lcm-eceme";
const isId=x=>Number.isSafeInteger(x)&&x>0;
const keyset=(o,keys,code)=>requireThat(exact(o,keys),code);

// Read-only policy assessment. This is a conservative candidate policy, not a claim
// about every effective GitHub rule or a substitute for negative tests in a sandbox.
function assessRuleset(r,{repository=CURRENT_REAL_REPO}={}){
 const blocks=[];const add=(b,c)=>{if(!b)blocks.push(c);};
 add(r?.source===repository&&r?.source_type==="Repository"&&r?.target==="branch"&&r?.enforcement==="active","ACTIVE_REPOSITORY_RULESET_REQUIRED");
 const selector=r?.conditions?.ref_name;
 add(Array.isArray(selector?.include)&&selector.include.includes("~DEFAULT_BRANCH")&&Array.isArray(selector?.exclude)&&selector.exclude.length===0,"DEFAULT_BRANCH_COVERAGE_UNCONFIRMED");
 add(Array.isArray(r?.bypass_actors)&&r.bypass_actors.length===0,"NO_BYPASS_REQUIRED");
 const rules=Array.isArray(r?.rules)?r.rules:[];
 const one=type=>{const matched=rules.filter(x=>x?.type===type);return matched.length===1?matched[0]:null;};
 add(!!one("deletion")&&!!one("non_fast_forward"),"DELETION_AND_FORCE_PUSH_PROTECTION_REQUIRED");
 const p=one("pull_request")?.parameters;
 add(Number.isSafeInteger(p?.required_approving_review_count)&&p.required_approving_review_count>=1,"INDEPENDENT_GITHUB_APPROVAL_REQUIRED");
 add(p?.dismiss_stale_reviews_on_push===true,"DISMISS_STALE_REVIEWS_REQUIRED");
 add(p?.require_last_push_approval===true,"LAST_PUSH_APPROVAL_REQUIRED");
 add(p?.required_review_thread_resolution===true,"THREAD_RESOLUTION_REQUIRED");
 const s=one("required_status_checks")?.parameters;
 add(s?.strict_required_status_checks_policy===true,"UP_TO_DATE_BRANCH_REQUIRED");
 add(Array.isArray(s?.required_status_checks)&&CHECKS.every(context=>s.required_status_checks.filter(x=>x?.context===context&&x.integration_id===CHECK_INTEGRATION).length===1 && s.required_status_checks.filter(x=>x?.context===context).length===1),"PINNED_REQUIRED_CHECKS_MISSING");
 return Object.freeze({status:blocks.length?"BLOCKED":"CANDIDATE_POLICY_MATCH",blockers:Object.freeze(blocks),notProofOfEffectiveProtection:true,publicationEnabled:false});
}

const baseFields=["source","repository","repositoryId","baseBranch","worker","account","proposal","draft","canonicalHead","canonicalSnapshot","ruleset","negativeTests"];
const proposalFields=["digest","state","draftId","version","contentDigest","planDigest","path","baseSha","author","reviewer"];
const draftFields=["id","version","author","path","content","archived"];
const stageFields={draft_pr:[],merge:["pr"],upload:["pr","merged","build","deployment"],promote:["pr","merged","build","deployment"],rollback:["pr","merged","build","deployment"],verify_rollback:["pr","merged","build","deployment"]};
const guardRepo=r=>r?.repository===TARGET.repository&&r?.repositoryId===TARGET.repositoryId;
const guardWorker=r=>r?.worker===TARGET.worker&&r?.account===TARGET.account;
const okChecks=(records,head)=>Array.isArray(records)&&records.length===CHECKS.length&&CHECKS.every(name=>records.filter(c=>exact(c,["name","sha","conclusion","integrationId"])&&c.name===name&&c.integrationId===CHECK_INTEGRATION&&c.sha===head&&c.conclusion==="success").length===1);
async function validateEvidence(e,stage,proposalDigest){
 requireThat(STEPS.includes(stage),"INVALID_STAGE");
 keyset(e,[...baseFields,...stageFields[stage]],"UNCONFIRMED_EVIDENCE");
 requireThat(e.source===TARGET.environment&&guardRepo(e)&&guardWorker(e)&&e.baseBranch===TARGET.baseBranch,"NOT_ISOLATED_FIXTURE");
 const p=e.proposal,d=e.draft;
 keyset(p,proposalFields,"INVALID_PROPOSAL");keyset(d,draftFields,"INVALID_DRAFT");
 requireThat(p.digest===proposalDigest&&has(p.digest,dig)&&p.state==="approved"&&has(p.draftId,uuid)&&has(p.author,uuid)&&has(p.reviewer,uuid)&&p.author!==p.reviewer&&Number.isSafeInteger(p.version)&&p.version>=1&&p.version<=20&&Object.hasOwn(PATHS,p.path)&&has(p.baseSha,sha)&&has(p.contentDigest,dig)&&has(p.planDigest,dig),"EDITORIAL_APPROVAL_REQUIRED");
 requireThat(d.id===p.draftId&&d.version===p.version&&d.author===p.author&&d.path===p.path&&d.archived===false&&typeof d.content==="string"&&Buffer.byteLength(d.content)<=250000&&hash(d.content)===p.contentDigest,"STALE_OR_ARCHIVED_DRAFT");
 let rows;try{rows=JSON.parse(d.content);}catch{fail("INVALID_CONTENT");}
 requireThat(validate(PATHS[p.path],rows)===true,"INVALID_CONTENT");
 keyset(e.canonicalSnapshot,["sha","rows","assets"],"CANONICAL_SNAPSHOT_REQUIRED");
 requireThat(e.canonicalSnapshot.sha===p.baseSha,"CANONICAL_SNAPSHOT_REQUIRED");
 // Reuse the existing canonical gate against pinned fixture bytes. This actor is
 // explicitly synthetic, never an authentication adapter or real session.
 const gate=createReviewGate({verifySession:async()=>({role:"administrator",aal:"aal2",active:true,sessionValid:true,userId:p.reviewer,sessionId:"00000000-0000-4000-8000-000000000001"}),readSnapshot:async path=>{requireThat(path===p.path,"INVALID_PATH");return e.canonicalSnapshot;},readHead:async()=>p.baseSha});
 const plan=await gate.prepare({bearer:"SYNTHETIC_FIXTURE_ONLY",raw:JSON.stringify({path:p.path,baseSha:p.baseSha,content:d.content})});
 requireThat(plan.digest===p.planDigest,"PLAN_MISMATCH");
 const releaseContentDigest=hash(plan.content);
 requireThat(assessRuleset(e.ruleset,{repository:TARGET.repository}).status==="CANDIDATE_POLICY_MATCH","PROTECTION_POLICY_BLOCKED");
 keyset(e.negativeTests,["repository","repositoryId","directPushDenied","appMergeDenied","otherRepositoryDenied"],"NEGATIVE_TESTS_REQUIRED");
 requireThat(guardRepo(e.negativeTests)&&e.negativeTests.directPushDenied===true&&e.negativeTests.appMergeDenied===true&&e.negativeTests.otherRepositoryDenied===true,"NEGATIVE_TESTS_REQUIRED");
 const sealed={...TARGET,proposalDigest:p.digest,planDigest:p.planDigest,contentDigest:p.contentDigest,releaseContentDigest,canonicalSnapshotDigest:hash(e.canonicalSnapshot),draftId:p.draftId,version:p.version,path:p.path,baseSha:p.baseSha,author:p.author,reviewer:p.reviewer};
 const facts={policyDigest:hash(e.ruleset),negativeTestsDigest:hash(e.negativeTests)};
 if(stage==="draft_pr"){
  requireThat(e.canonicalHead===p.baseSha,"BASE_DRIFT");
  return {sealed,facts};
 }
 const pr=e.pr;
 keyset(pr,["repository","repositoryId","number","baseBranch","baseSha","headSha","state","draft","files","checks","reviews"],"PR_EVIDENCE_REQUIRED");
 requireThat(guardRepo(pr)&&isId(pr.number)&&pr.baseBranch===TARGET.baseBranch&&pr.baseSha===p.baseSha&&has(pr.headSha,sha)&&pr.headSha!==p.baseSha&&pr.draft===false,"PR_EVIDENCE_REQUIRED");
 requireThat(Array.isArray(pr.files)&&pr.files.length===1&&exact(pr.files[0],["path","status","contentDigest"])&&pr.files[0].path===p.path&&pr.files[0].status==="modified"&&pr.files[0].contentDigest===releaseContentDigest,"UNEXPECTED_DIFF");
 requireThat(okChecks(pr.checks,pr.headSha),"CHECKS_NOT_BOUND_TO_HEAD");
 requireThat(Array.isArray(pr.reviews)&&pr.reviews.length>=1&&pr.reviews.every(x=>exact(x,["actor","headSha","decision"])&&has(x.actor,uuid)&&x.headSha===pr.headSha&&x.decision==="approved")&&pr.reviews.some(x=>x.actor!==p.author),"GITHUB_REVIEW_REQUIRED");
 Object.assign(facts,{prNumber:pr.number,prHead:pr.headSha,prEvidenceDigest:hash(pr)});
 if(stage==="merge"){
  requireThat(pr.state==="open"&&e.canonicalHead===p.baseSha,"BASE_DRIFT_OR_PR_CLOSED");
  return {sealed,facts};
 }
 requireThat(pr.state==="merged","MERGE_NOT_CONFIRMED");
 const m=e.merged,b=e.build,w=e.deployment;
 keyset(m,["repository","repositoryId","prNumber","headSha","previousSha","commitSha","contentDigest"],"MERGE_EVIDENCE_REQUIRED");
 requireThat(guardRepo(m)&&m.prNumber===pr.number&&m.headSha===pr.headSha&&m.previousSha===p.baseSha&&has(m.commitSha,sha)&&m.commitSha!==p.baseSha&&m.contentDigest===releaseContentDigest&&e.canonicalHead===m.commitSha,"MERGE_EVIDENCE_REQUIRED");
 keyset(b,["repository","repositoryId","commitSha","artifactDigest","checks","privatePreviewPassed"],"BUILD_EVIDENCE_REQUIRED");
 requireThat(guardRepo(b)&&b.commitSha===m.commitSha&&has(b.artifactDigest,dig)&&okChecks(b.checks,b.commitSha)&&b.privatePreviewPassed===true,"BUILD_EVIDENCE_REQUIRED");
 keyset(w,["worker","account","previousVersion","previousArtifactDigest","previousAvailable","candidateVersion","candidateArtifactDigest","trafficVersion","trafficPercent","regressionPassed","rollbackTestPassed"],"DEPLOYMENT_EVIDENCE_REQUIRED");
 requireThat(guardWorker(w)&&has(w.previousVersion,uuid)&&has(w.previousArtifactDigest,dig)&&w.previousAvailable===true&&w.rollbackTestPassed===true,"ROLLBACK_NOT_AVAILABLE");
 requireThat(w.trafficPercent===100,"UNEXPECTED_TRAFFIC");
 Object.assign(facts,{mergeSha:m.commitSha,buildArtifact:b.artifactDigest,previousVersion:w.previousVersion,previousArtifact:w.previousArtifactDigest});
 if(stage==="upload"){
  requireThat(w.candidateVersion===null&&w.candidateArtifactDigest===null&&w.trafficVersion===w.previousVersion,"UPLOAD_STATE_CONFLICT");
  return {sealed,facts};
 }
 requireThat(has(w.candidateVersion,uuid)&&w.candidateVersion!==w.previousVersion&&w.candidateArtifactDigest===b.artifactDigest&&w.regressionPassed===true,"CANDIDATE_NOT_VERIFIED");
 Object.assign(facts,{candidateVersion:w.candidateVersion,candidateArtifact:w.candidateArtifactDigest});
 if(stage==="promote")requireThat(w.trafficVersion===w.previousVersion,"TRAFFIC_DRIFT");
 if(stage==="rollback")requireThat(w.trafficVersion===w.candidateVersion,"ROLLBACK_TARGET_CONFLICT");
 if(stage==="verify_rollback")requireThat(w.trafficVersion===w.previousVersion,"ROLLBACK_NOT_OBSERVED");
 return {sealed,facts};
}

const sigKeys=["kind","stage","manifestDigest","authority","nonce","issuedAt","expiresAt"];
function signaturePayload(x){keyset(x,sigKeys,"INVALID_AUTHORIZATION");return JSON.stringify(Object.fromEntries(sigKeys.map(k=>[k,x[k]])));}
function parseAuthorization(a,{stage,manifestDigest,authority,clock,publicKey}){
 keyset(a,[...sigKeys,"signature"],"INVALID_AUTHORIZATION");
 const {signature,...payload}=a;
 const now=clock();
 requireThat(payload.kind==="lcm-synthetic-stage-authorization-v1"&&payload.stage===stage&&payload.manifestDigest===manifestDigest&&payload.authority===authority&&has(payload.nonce,uuid)&&Number.isSafeInteger(payload.issuedAt)&&Number.isSafeInteger(payload.expiresAt)&&Number.isSafeInteger(now)&&payload.issuedAt<=now&&payload.expiresAt>now&&payload.expiresAt>payload.issuedAt&&payload.expiresAt-payload.issuedAt<=600000,"INVALID_OR_EXPIRED_AUTHORIZATION");
 requireThat(typeof signature==="string"&&/^[A-Za-z0-9_-]{86}$/.test(signature),"INVALID_SIGNATURE");
 let ok=false;try{ok=verify(null,Buffer.from(signaturePayload(payload)),publicKey,Buffer.from(signature,"base64url"));}catch{}
 requireThat(ok,"INVALID_SIGNATURE");return payload;
}
function createRehearsal({mode,filename,authority,authorityPublicKey,readEvidence,clock=Date.now}={}){
 requireThat(mode===TARGET.environment&&typeof filename==="string"&&isAbsolute(filename)&&filename.endsWith(".sqlite")&&has(authority,uuid)&&typeof readEvidence==="function"&&typeof clock==="function","ISOLATED_CONFIGURATION_REQUIRED");
 let key;try{key=authorityPublicKey?.type==="public"?authorityPublicKey:createPublicKey(authorityPublicKey);}catch{fail("INVALID_AUTHORITY_KEY");}requireThat(key.asymmetricKeyType==="ed25519","INVALID_AUTHORITY_KEY");
 const db=new DatabaseSync(filename);
 db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS stage_receipts(proposal TEXT NOT NULL,stage TEXT NOT NULL,nonce TEXT NOT NULL UNIQUE,manifest TEXT NOT NULL,receipt_digest TEXT NOT NULL UNIQUE,recorded_at INTEGER NOT NULL,PRIMARY KEY(proposal,stage));
 CREATE TRIGGER IF NOT EXISTS stage_no_update BEFORE UPDATE ON stage_receipts BEGIN SELECT RAISE(ABORT,'append only'); END;
 CREATE TRIGGER IF NOT EXISTS stage_no_delete BEFORE DELETE ON stage_receipts BEGIN SELECT RAISE(ABORT,'append only'); END;`);
 const last=proposal=>db.prepare("SELECT stage,manifest,receipt_digest FROM stage_receipts WHERE proposal=? ORDER BY rowid DESC LIMIT 1").get(proposal);
 const tx=fn=>{db.exec("BEGIN IMMEDIATE");try{const v=fn();db.exec("COMMIT");return v;}catch(e){db.exec("ROLLBACK");throw e;}};
 function assertSequence(stage,prior,verified){
  const i=STEPS.indexOf(stage);requireThat(i>=0&&(i===0?!prior:prior?.stage===STEPS[i-1]),"STAGE_CONFLICT");
  if(!prior)return;
  const old=JSON.parse(prior.manifest);
  requireThat(JSON.stringify(old.sealed)===JSON.stringify(verified.sealed),"SEALED_IDENTITY_CHANGED");
  const current=verified.facts;
  for(const k of ["policyDigest","negativeTestsDigest","prNumber","prHead","mergeSha","buildArtifact","previousVersion","previousArtifact","candidateVersion","candidateArtifact"]){if(Object.hasOwn(old.facts,k))requireThat(old.facts[k]===current[k],"STAGE_EVIDENCE_CHANGED");}
 }
 async function prepare(proposalDigest,stage){
  requireThat(has(proposalDigest,dig)&&STEPS.includes(stage),"INVALID_REQUEST");
  const e=await readEvidence({proposalDigest,stage});const verified=await validateEvidence(e,stage,proposalDigest);
  requireThat(authority!==verified.sealed.author&&authority!==verified.sealed.reviewer,"DISTINCT_AUTHORITY_REQUIRED");
  const prior=last(proposalDigest);assertSequence(stage,prior,verified);
  const manifest={kind:"lcm-synthetic-release-manifest-v1",stage,authority,priorReceipt:prior?.receipt_digest??null,sealed:verified.sealed,facts:verified.facts};
  return {manifest,manifestDigest:hash(manifest),...FLAGS};
 }
 async function confirm({proposalDigest,stage,authorization}={}){
  const preview=await prepare(proposalDigest,stage);
  const a=parseAuthorization(authorization,{stage,manifestDigest:preview.manifestDigest,authority,clock,publicKey:key});
  // Re-read external evidence after signature verification; a fixture can change during an await.
  const fresh=await prepare(proposalDigest,stage);
  requireThat(fresh.manifestDigest===preview.manifestDigest,"EVIDENCE_CHANGED");
  return tx(()=>{
   const current=last(proposalDigest);assertSequence(stage,current,{sealed:fresh.manifest.sealed,facts:fresh.manifest.facts});
   requireThat((current?.receipt_digest??null)===fresh.manifest.priorReceipt,"CONCURRENT_STAGE_CHANGE");
   parseAuthorization(authorization,{stage,manifestDigest:fresh.manifestDigest,authority,clock,publicKey:key});
   requireThat(!db.prepare("SELECT 1 FROM stage_receipts WHERE nonce=?").get(a.nonce),"AUTHORIZATION_REPLAY");
   const recordedAt=clock(),receipt={kind:"synthetic-stage-rehearsed",stage,proposalDigest,manifestDigest:fresh.manifestDigest,priorReceipt:fresh.manifest.priorReceipt,authority,nonce:a.nonce,recordedAt,...FLAGS};
   const receiptDigest=hash(receipt);
   db.prepare("INSERT INTO stage_receipts VALUES(?,?,?,?,?,?)").run(proposalDigest,stage,a.nonce,JSON.stringify(fresh.manifest),receiptDigest,recordedAt);
   return Object.freeze({...receipt,receiptDigest});
  });
 }
 return Object.freeze({prepare,confirm,inspect:proposalDigest=>{requireThat(has(proposalDigest,dig),"INVALID_REQUEST");return db.prepare("SELECT stage,receipt_digest,recorded_at FROM stage_receipts WHERE proposal=? ORDER BY rowid").all(proposalDigest);},close:()=>db.close()});
}
module.exports={TARGET,STEPS,FLAGS,hash,assessRuleset,validateEvidence,signaturePayload,createRehearsal};
