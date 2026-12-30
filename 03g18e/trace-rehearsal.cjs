"use strict";
// Local, synthetic end-to-end byte reconciliation. No live release or network adapter.
const { createHash, randomUUID, generateKeyPairSync, sign, verify, createPublicKey } = require("node:crypto");
const { mkdtempSync, writeFileSync, readFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { execFileSync } = require("node:child_process");
const { isDeepStrictEqual: same } = require("node:util");
const { createReviewGate } = require("../tools/content-review/gate.cjs");

const PATH = "data_news.json";
const SCOPE = Object.freeze({ mode:"LOCAL_SYNTHETIC_ONLY", repository:"lcm-fixture/isolated-release", worker:"lcm-fixture-release", content:"FICTITIOUS_ONLY" });
const FLAGS = Object.freeze({ publicationEnabled:false, authorizationIssued:false, githubWriteEnabled:false, mergeEnabled:false, uploadEnabled:false, promotionEnabled:false, rollbackEnabled:false });
const ID = n => "00000000-0000-4000-8000-" + String(n).padStart(12,"0");
const AUTHOR=ID(11), REVIEWER=ID(12), DRAFT=ID(20);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const sha = /^[a-f0-9]{40}$/;
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const obj = (type,bytes) => createHash("sha1").update(Buffer.from(type+" "+bytes.length+"\0")).update(bytes).digest("hex");
const b64 = bytes => Buffer.from(bytes).toString("base64");
const unb64 = s => {
  need(typeof s==="string" && s.length>0 && s.length<=400000,"INVALID_BYTES");
  const b=Buffer.from(s,"base64"); need(b.toString("base64")===s,"INVALID_BYTES"); return b;
};
const need = (ok,code) => { if (!ok) throw Error(code); };
const exact = (a,b,code) => need(same(a,b),code);
const canonical = rows => JSON.stringify(rows,null,2)+"\n";
const lang = s => ({pt:s,en:s,es:s});
const ORIGINAL=[{title:lang("Notícia fictícia — NÃO PUBLICAR"),desc:lang("Descrição fictícia"),image:"brasao-lcm.png"}];
const EDITED=[{...ORIGINAL[0],title:lang("Notícia fictícia revisada — NÃO PUBLICAR")}];
const PINS = Object.freeze({
  "03g18c/readiness-receipt.json":"6372f1fecf85b6b2ee08c6292ce2d8d703885990",
  "03g18d/cloudflare-preview-receipt.json":"2cabe3a46ed9f8c3044fd8f00a534de61f41d4e0"
});
function historicalEvidence(root=join(__dirname,"..")) {
  const proofs=Object.fromEntries(Object.entries(PINS).map(([path,expected])=>{
    const bytes=readFileSync(join(root,path));
    need(obj("blob",bytes)===expected,"HISTORICAL_PIN_MISMATCH:"+path);
    return [path,JSON.parse(bytes)];
  }));
  const c=proofs["03g18c/readiness-receipt.json"], d=proofs["03g18d/cloudflare-preview-receipt.json"];
  need(c.report.status==="PUBLICATION_BLOCKED" && d.status==="PRIVATE_PREVIEW_VERIFIED_SYNTHETIC_ONLY" &&
    d.scope.worker==="lcm-release-sandbox" && d.scope.traffic_promotion===false &&
    d.tests.some(t=>t.id==="authenticated_candidate" && t.status==="PASS" && t.observed_body.version==="candidate-v2") &&
    d.tests.some(t=>t.id==="normal_baseline_after_preview" && t.status==="PASS" && t.observed_body.version==="baseline-v1") &&
    d.tests.some(t=>t.id==="deployments_readback" && t.traffic_percent===100 && t.candidate_has_no_observed_traffic_allocation===true),
    "HISTORICAL_RECEIPT_SCOPE_MISMATCH");
  return { pinnedBlobs:PINS, privatePreview:"HISTORICAL_LIVE_SYNTHETIC_PASS", publication:"BLOCKED",
    remoteArtifactAttestation:"PENDING", integratedLiveRelease:"PENDING", independentRealReview:"PENDING" };
}
async function prepare(base, original, raw) {
  // Deliberately fixture-only adapter: no real bearer or account. Use only the gate's computed content and plan digest.
  const gate=createReviewGate({
    verifySession:async bearer=>{need(bearer==="FIXTURE_ONLY","NOT_FIXTURE");return {role:"administrator",aal:"aal2",active:true,sessionValid:true,userId:REVIEWER,sessionId:ID(31)};},
    readSnapshot:async path=>{need(path===PATH,"FIXTURE_PATH");return {sha:base,rows:JSON.parse(original),assets:["brasao-lcm.png"]};},
    readHead:async()=>base
  });
  return gate.prepare({bearer:"FIXTURE_ONLY",raw:JSON.stringify({path:PATH,baseSha:base,content:raw})});
}
function gitLocal(cwd) {
  const env={PATH:process.env.PATH,HOME:cwd,LC_ALL:"C",GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",
    GIT_AUTHOR_NAME:"LCM Local Fixture",GIT_AUTHOR_EMAIL:"fixture@example.invalid",
    GIT_COMMITTER_NAME:"LCM Local Fixture",GIT_COMMITTER_EMAIL:"fixture@example.invalid",
    GIT_AUTHOR_DATE:"2026-12-30T12:00:00Z",GIT_COMMITTER_DATE:"2026-12-30T12:00:00Z"};
  const run=(...args)=>execFileSync("git",["-c","core.hooksPath=/dev/null","-c","commit.gpgsign=false",...args],{cwd,env,maxBuffer:1_000_000,stdio:["ignore","pipe","pipe"]});
  const id=(...args)=>run(...args).toString().trim();
  const proof=commit=>({sha:commit,raw:b64(run("cat-file","commit",commit)),tree:b64(run("cat-file","tree",id("rev-parse",commit+"^{tree}"))),bytes:b64(run("show",commit+":"+PATH))});
  return {run,id,proof};
}
function validateCommit(p, parents) {
  need(p && typeof p.sha==="string" && sha.test(p.sha),"INVALID_COMMIT");
  const raw=unb64(p.raw), tree=unb64(p.tree), data=unb64(p.bytes);
  need(obj("commit",raw)===p.sha,"COMMIT_HASH_MISMATCH");
  const headers=raw.toString("utf8").split("\n\n")[0].split("\n");
  exact(headers.filter(l=>l.startsWith("tree ")),["tree "+obj("tree",tree)],"COMMIT_TREE_MISMATCH");
  exact(headers.filter(l=>l.startsWith("parent ")),parents.map(s=>"parent "+s),"COMMIT_PARENT_MISMATCH");
  // Single allowed file: validate the exact binary tree entry, detecting extra files.
  const expected=Buffer.concat([Buffer.from("100644 "+PATH+"\0"),Buffer.from(obj("blob",data),"hex")]);
  need(tree.equals(expected),"UNEXPECTED_TREE_OR_FILE_BYTES");
  return data;
}
function workerBytes(data,commit,label) {
  const text=data.toString("utf8");
  const health={environment:SCOPE.mode,content:SCOPE.content,version:label,commit,dataSha256:digest(data),production:false};
  return Buffer.from("const data="+JSON.stringify(text)+";\nconst health="+JSON.stringify(health)+";\nexport default {async fetch(req){const path=new URL(req.url).pathname; if(req.method!==\"GET\")return new Response(null,{status:405});if(path===\"/health\")return new Response(JSON.stringify(health),{headers:{\"Content-Type\":\"application/json\"}});if(path===\"/"+PATH+"\")return new Response(data,{headers:{\"Content-Type\":\"application/json\"}});return new Response(null,{status:404});}};\n");
}
async function sample(bytes) {
  // Only locally generated and subsequently byte-verified modules are executed.
  const w=(await import("data:text/javascript;base64,"+b64(bytes))).default;
  const h=await w.fetch(new Request("https://fixture.invalid/health")), d=await w.fetch(new Request("https://fixture.invalid/"+PATH));
  return {healthStatus:h.status,health:JSON.parse(await h.text()),dataStatus:d.status,dataSha256:digest(Buffer.from(await d.arrayBuffer()))};
}
const approvalFields = p => ({scope:SCOPE,releaseId:p.releaseId,draftId:p.draftId,version:p.version,archived:p.archived,state:p.state,author:p.author,reviewer:p.reviewer,baseSha:p.baseSha,rawSha256:p.rawSha256,planSha256:p.planSha256,approvedBytesSha256:p.approvedBytesSha256});
const signatureBytes = p => Buffer.from(JSON.stringify(approvalFields(p)));
const eventNames=["upload_without_promotion","anonymous_preview","authenticated_preview","promotion","rollback","verify_rollback"];
const result = (status, details={})=>({schema:"lcm-03g18e-local-trace-v1",status,scope:SCOPE,...FLAGS,releaseGate:"PUBLICATION_BLOCKED",...details});
async function audit(bundle, reviewerKey) {
  try {
    exact(bundle.scope,SCOPE,"NOT_ISOLATED_FIXTURE");
    exact(bundle.flags,FLAGS,"EFFECT_FLAGS_CHANGED");
    need(uuid.test(bundle.releaseId),"INVALID_RELEASE_ID");
    const {base,head,merge}=bundle.git;
    const baseline=validateCommit(base,[]);
    const proposed=validateCommit(head,[base.sha]);
    const merged=validateCommit(merge,[base.sha,head.sha]);
    need(base.sha!==head.sha && head.sha!==merge.sha && merged.equals(proposed),"MERGE_CONTENT_OR_ID_MISMATCH");
    const p=bundle.proposal;
    need(p.releaseId===bundle.releaseId && p.draftId===DRAFT && p.state==="approved" && p.archived===false && p.version===1 && p.author===AUTHOR &&
      p.reviewer===REVIEWER && p.author!==p.reviewer && p.baseSha===base.sha,"APPROVAL_BINDING_MISMATCH");
    const raw=unb64(p.raw);
    need(baseline.equals(Buffer.from(canonical(ORIGINAL))) && raw.equals(Buffer.from(JSON.stringify(EDITED))),"NON_FIXTURE_CONTENT");
    const plan=await prepare(base.sha,baseline.toString(),raw.toString());
    need(p.rawSha256===digest(raw) && p.planSha256===plan.digest && p.approvedBytesSha256===digest(proposed) &&
      proposed.equals(Buffer.from(plan.content)),"APPROVED_BYTES_MISMATCH");
    need(reviewerKey?.type==="public" && reviewerKey.asymmetricKeyType==="ed25519" &&
      verify(null,signatureBytes(p),reviewerKey,unb64(p.signature)),"FIXTURE_APPROVAL_SIGNATURE_MISMATCH");
    exact(bundle.pr,{number:1,baseSha:base.sha,headSha:head.sha,reviewer:REVIEWER,reviewHead:head.sha,
      approvedBytesSha256:digest(proposed),mergeSha:merge.sha,synthetic:true},"PR_LINK_MISMATCH");
    const old=workerBytes(baseline,base.sha,"baseline-local"), next=workerBytes(merged,merge.sha,"candidate-local");
    const builds=bundle.builds;
    for (const [record,bytes,commit] of [[builds.baseline,old,base.sha],[builds.candidate,next,merge.sha]]) {
      need(record.commit===commit && record.sha256===digest(bytes) && unb64(record.bytes).equals(bytes),"BUILD_ARTIFACT_MISMATCH");
    }
    const v=bundle.versions;
    need(uuid.test(v.baseline.id) && uuid.test(v.candidate.id) && v.baseline.id!==v.candidate.id,"VERSION_ID_MISMATCH");
    for (const [record,bytes] of [[v.baseline,old],[v.candidate,next]]) {
      need(record.artifactSha256===digest(bytes) && digest(unb64(record.downloadedBytes))===digest(bytes)
        && unb64(record.downloadedBytes).equals(bytes),"STORED_ARTIFACT_MISMATCH");
    }
    const [oldSample,newSample]=await Promise.all([sample(old),sample(next)]);
    const event=(name,traffic,preview,status,observation)=>({name,releaseId:bundle.releaseId,trafficVersion:traffic.id,trafficPercent:100,
      previewVersion:preview?.id??null,previewStatus:status,observedArtifactSha256:preview && status===200?preview.artifactSha256:traffic.artifactSha256,
      observed:observation});
    const expected=[
      event(eventNames[0],v.baseline,null,null,oldSample),
      event(eventNames[1],v.baseline,v.candidate,401,null),
      event(eventNames[2],v.baseline,v.candidate,200,newSample),
      event(eventNames[3],v.candidate,null,null,newSample),
      event(eventNames[4],v.baseline,null,null,oldSample),
      event(eventNames[5],v.baseline,null,null,oldSample)
    ];
    need(Array.isArray(bundle.events) && bundle.events.length===expected.length,"EVENT_SEQUENCE_MISMATCH");
    let prior=null;
    for(let i=0;i<expected.length;i++){
      const record={...expected[i],prior};const hash=digest(JSON.stringify(record));
      exact(bundle.events[i],{...record,receiptSha256:hash},"EVENT_OR_CHAIN_MISMATCH:"+eventNames[i]);prior=hash;
    }
    return result("LOCAL_TRACE_VERIFIED",{releaseId:bundle.releaseId,proposalSha256:digest(signatureBytes(p)),baseCommit:base.sha,
      proposalCommit:head.sha,mergeCommit:merge.sha,approvedContentSha256:digest(proposed),buildArtifactSha256:digest(next),
      candidateVersion:v.candidate.id,baselineVersion:v.baseline.id,baselineArtifactSha256:digest(old),finalReceiptSha256:prior,
      observations:bundle.events.map(e=>({stage:e.name,receiptSha256:e.receiptSha256,trafficVersion:e.trafficVersion,trafficPercent:e.trafficPercent,previewStatus:e.previewStatus})),
      historical:historicalEvidence(),limitations:["Local Git objects, byte-level generated Worker and local simulated version store; no real PR merge or remote deployment.",
        "Fixture reviewer signature is verified against the key generated for this local run, not an independent human identity.",
        "Preview authentication is a local simulation; actual Cloudflare evidence is separate and historical.",
        "Receipt digests detect inconsistent events, not replacement of the entire untrusted bundle or distributed atomicity."]});
  }catch(e){return result("LOCAL_TRACE_BLOCKED",{blocker:e.message});}
}
async function rehearse(){
  const dir=mkdtempSync(join(tmpdir(),"lcm-03g18e-"));
  try{
    const g=gitLocal(dir);g.run("init","--object-format=sha1","-b","main");
    const original=canonical(ORIGINAL),raw=JSON.stringify(EDITED);
    writeFileSync(join(dir,PATH),original);g.run("add","--",PATH);g.run("commit","-m","Synthetic baseline");
    const base=g.proof(g.id("rev-parse","HEAD"));
    const plan=await prepare(base.sha,original,raw);
    const keys=generateKeyPairSync("ed25519"), releaseId=randomUUID();
    const p={releaseId,draftId:DRAFT,version:1,archived:false,state:"approved",author:AUTHOR,reviewer:REVIEWER,baseSha:base.sha,
      raw:b64(raw),rawSha256:digest(raw),planSha256:plan.digest,approvedBytesSha256:digest(plan.content)};
    p.signature=b64(sign(null,signatureBytes(p),keys.privateKey));
    g.run("switch","-c","fixture-proposal");writeFileSync(join(dir,PATH),plan.content);g.run("add","--",PATH);g.run("commit","-m","Approved synthetic bytes");
    const head=g.proof(g.id("rev-parse","HEAD"));g.run("switch","main");g.run("merge","--no-ff","--no-edit","fixture-proposal");
    const merge=g.proof(g.id("rev-parse","HEAD"));need(g.id("remote")==="" && g.id("status","--porcelain")==="","LOCAL_REPOSITORY_DIRTY");
    const old=workerBytes(unb64(base.bytes),base.sha,"baseline-local"), next=workerBytes(unb64(merge.bytes),merge.sha,"candidate-local");
    const build=(bytes,commit)=>({commit,sha256:digest(bytes),bytes:b64(bytes)});
    // Byte copies in a local isolated version store, not a Cloudflare adapter.
    const store=new Map(), ids={baseline:randomUUID(),candidate:randomUUID()};
    store.set(ids.baseline,Buffer.from(old));let traffic=ids.baseline;
    const read=id=>Buffer.from(store.get(id));
    const events=[];let prior=null;
    const observe=async(name,preview=null,authenticated=false)=>{
      const denied=preview!==null&&!authenticated, selected=preview!==null&&authenticated?preview:traffic;
      const bytes=read(selected);const rec={name,releaseId,trafficVersion:traffic,trafficPercent:100,previewVersion:preview,
        previewStatus:preview===null?null:denied?401:200,observedArtifactSha256:digest(bytes),observed:denied?null:await sample(bytes),prior};
      prior=digest(JSON.stringify(rec));events.push({...rec,receiptSha256:prior});
    };
    store.set(ids.candidate,Buffer.from(next));await observe("upload_without_promotion");
    await observe("anonymous_preview",ids.candidate);await observe("authenticated_preview",ids.candidate,true);
    traffic=ids.candidate;await observe("promotion");traffic=ids.baseline;await observe("rollback");await observe("verify_rollback");
    const version=id=>({id,artifactSha256:digest(read(id)),downloadedBytes:b64(read(id))});
    const bundle={scope:SCOPE,flags:FLAGS,releaseId,proposal:p,git:{base,head,merge},
      pr:{number:1,baseSha:base.sha,headSha:head.sha,reviewer:REVIEWER,reviewHead:head.sha,approvedBytesSha256:digest(plan.content),mergeSha:merge.sha,synthetic:true},
      builds:{baseline:build(old,base.sha),candidate:build(next,merge.sha)},versions:{baseline:version(ids.baseline),candidate:version(ids.candidate)},events};
    const publicKeyPem=keys.publicKey.export({format:"pem",type:"spki"});
    return {bundle,publicKeyPem,report:await audit(bundle,keys.publicKey)};
  }finally{rmSync(dir,{recursive:true,force:true});}
}
async function cli(){
  if(process.argv.length===2){const {report}=await rehearse();console.log(JSON.stringify(report,null,2));if(report.status!=="LOCAL_TRACE_VERIFIED")process.exitCode=2;return;}
  if(process.argv.length===4 && process.argv[2]==="--verify"){
    const evidence=JSON.parse(readFileSync(process.argv[3],"utf8"));
    const verified=await audit(evidence.bundle,createPublicKey(evidence.publicKeyPem));
    need(verified.status==="LOCAL_TRACE_VERIFIED","SAVED_TRACE_INVALID:"+verified.blocker);
    exact(verified,evidence.report,"SAVED_REPORT_MISMATCH");
    console.log(JSON.stringify(verified,null,2));return;
  }
  throw Error("Usage: node 03g18e/trace-rehearsal.cjs [--verify receipt.json]");
}
if(require.main===module)cli().catch(e=>{console.error(e.message);process.exitCode=2;});
module.exports={rehearse,audit,historicalEvidence,FLAGS,PINS,createPublicKey};
