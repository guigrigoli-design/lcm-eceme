"use strict";
const {test,before}=require("node:test");
const assert=require("node:assert/strict");
const {createHash,generateKeyPairSync}=require("node:crypto");
const {rehearse,audit,historicalEvidence,FLAGS,createPublicKey}=require("./trace-rehearsal.cjs");
let run,key;
before(async()=>{run=await rehearse();key=createPublicKey(run.publicKeyPem);});
const flip=s=>Buffer.concat([Buffer.from(s,"base64"),Buffer.from(" ")]).toString("base64");
const rechain=events=>{let prior=null;for(const event of events){event.prior=prior;delete event.receiptSha256;prior=createHash("sha256").update(JSON.stringify(event)).digest("hex");event.receiptSha256=prior;}};
test("actual local Git objects and deterministic artifact bytes bind approval to six local transitions",async()=>{
  assert.equal(run.report.status,"LOCAL_TRACE_VERIFIED");assert.equal(run.report.releaseGate,"PUBLICATION_BLOCKED");
  for(const [k,v] of Object.entries(FLAGS)) assert.equal(run.report[k],v);
  assert.equal(run.report.observations.length,6);
  assert.equal(run.report.observations[2].previewStatus,200);
  assert.equal(run.report.observations[2].trafficVersion,run.report.baselineVersion);
  assert.equal(run.report.observations[3].trafficVersion,run.report.candidateVersion);
  assert.equal(run.report.observations[5].trafficVersion,run.report.baselineVersion);
  assert.deepEqual(await audit(run.bundle,key),run.report);
});
test("repeated independent local build yields same commit and artifact digests but distinct run and version identifiers",async()=>{
  const second=await rehearse();
  assert.equal(second.report.status,"LOCAL_TRACE_VERIFIED");
  for(const k of ["baseCommit","proposalCommit","mergeCommit","buildArtifactSha256","approvedContentSha256","baselineArtifactSha256"]) assert.equal(second.report[k],run.report[k]);
  for(const k of ["releaseId","candidateVersion","baselineVersion","finalReceiptSha256"]) assert.notEqual(second.report[k],run.report[k]);
});
test("historical preview classified separately; no remote attestation or real approval",()=>{
  const h=historicalEvidence();assert.equal(h.privatePreview,"HISTORICAL_LIVE_SYNTHETIC_PASS");
  assert.equal(h.remoteArtifactAttestation,"PENDING");assert.equal(h.independentRealReview,"PENDING");
});
test("historical files absent fails closed",()=>assert.throws(()=>historicalEvidence("/invalid-fixture-root")));
test("a different public key cannot verify approval",async()=>{
  const x=await audit(run.bundle,generateKeyPairSync("ed25519").publicKey);
  assert.equal(x.blocker,"FIXTURE_APPROVAL_SIGNATURE_MISMATCH");assert.equal(x.releaseGate,"PUBLICATION_BLOCKED");
});
for(const [name,mutate,code] of [
 ["actual institutional repository",b=>b.scope.repository="guigrigoli-design/lcm-eceme","NOT_ISOLATED_FIXTURE"],
 ["real worker target",b=>b.scope.worker="lcm-eceme-prod","NOT_ISOLATED_FIXTURE"],
 ["publication flag enabled",b=>b.flags.publicationEnabled=true,"EFFECT_FLAGS_CHANGED"],
 ["approval replayed from another release",b=>b.proposal.releaseId="11111111-1111-4111-8111-111111111111","APPROVAL_BINDING_MISMATCH"],
 ["archived approval",b=>b.proposal.archived=true,"APPROVAL_BINDING_MISMATCH"],
 ["wrong proposal version",b=>b.proposal.version=2,"APPROVAL_BINDING_MISMATCH"],
 ["same author/reviewer",b=>b.proposal.reviewer=b.proposal.author,"APPROVAL_BINDING_MISMATCH"],
 ["different approval base",b=>b.proposal.baseSha=b.git.head.sha,"APPROVAL_BINDING_MISMATCH"],
 ["modified raw content",b=>b.proposal.raw=flip(b.proposal.raw),"NON_FIXTURE_CONTENT"],
 ["plan digest mismatch",b=>b.proposal.planSha256="0".repeat(64),"APPROVED_BYTES_MISMATCH"],
 ["approval signature changed",b=>b.proposal.signature=flip(b.proposal.signature),"FIXTURE_APPROVAL_SIGNATURE_MISMATCH"],
 ["raw Git commit object changed",b=>b.git.merge.raw=flip(b.git.merge.raw),"COMMIT_HASH_MISMATCH"],
 ["raw Git tree changed",b=>b.git.merge.tree=flip(b.git.merge.tree),"COMMIT_TREE_MISMATCH"],
 ["Git content bytes changed",b=>b.git.head.bytes=flip(b.git.head.bytes),"UNEXPECTED_TREE_OR_FILE_BYTES"],
 ["wrong merge parent chain",b=>b.git.merge=structuredClone(b.git.head),"COMMIT_PARENT_MISMATCH"],
 ["PR review attached to wrong head",b=>b.pr.reviewHead=b.git.base.sha,"PR_LINK_MISMATCH"],
 ["PR head not the reviewed commit",b=>b.pr.headSha=b.git.merge.sha,"PR_LINK_MISMATCH"],
 ["build points to wrong commit",b=>b.builds.candidate.commit=b.git.base.sha,"BUILD_ARTIFACT_MISMATCH"],
 ["build file changed retaining declared digest",b=>b.builds.candidate.bytes=flip(b.builds.candidate.bytes),"BUILD_ARTIFACT_MISMATCH"],
 ["baseline artifact changed",b=>b.builds.baseline.bytes=flip(b.builds.baseline.bytes),"BUILD_ARTIFACT_MISMATCH"],
 ["version prefix not full UUID",b=>b.versions.candidate.id=b.versions.candidate.id.slice(0,8),"VERSION_ID_MISMATCH"],
 ["candidate equals baseline version",b=>b.versions.candidate.id=b.versions.baseline.id,"VERSION_ID_MISMATCH"],
 ["actual stored bytes differ",b=>b.versions.candidate.downloadedBytes=flip(b.versions.candidate.downloadedBytes),"STORED_ARTIFACT_MISMATCH"],
 ["actual stored baseline differs",b=>b.versions.baseline.downloadedBytes=flip(b.versions.baseline.downloadedBytes),"STORED_ARTIFACT_MISMATCH"],
 ["missing preview stage",b=>b.events.splice(2,1),"EVENT_SEQUENCE_MISMATCH"],
 ["reordered events",b=>{[b.events[1],b.events[2]]=[b.events[2],b.events[1]];rechain(b.events);},"EVENT_OR_CHAIN_MISMATCH:anonymous_preview"],
 ["anonymous preview exposed",b=>{b.events[1].previewStatus=200;rechain(b.events);},"EVENT_OR_CHAIN_MISMATCH:anonymous_preview"],
 ["preview returned baseline artifact",b=>{b.events[2].observed=b.events[0].observed;rechain(b.events);},"EVENT_OR_CHAIN_MISMATCH:authenticated_preview"],
 ["preview redirected traffic",b=>{b.events[2].trafficVersion=b.versions.candidate.id;rechain(b.events);},"EVENT_OR_CHAIN_MISMATCH:authenticated_preview"],
 ["partial traffic promotion",b=>{b.events[3].trafficPercent=50;rechain(b.events);},"EVENT_OR_CHAIN_MISMATCH:promotion"],
 ["wrong rollback version",b=>{b.events[4].trafficVersion=b.versions.candidate.id;rechain(b.events);},"EVENT_OR_CHAIN_MISMATCH:rollback"],
 ["incorrect rollback content",b=>{b.events[5].observed=b.events[3].observed;rechain(b.events);},"EVENT_OR_CHAIN_MISMATCH:verify_rollback"],
 ["receipt chain corrupted",b=>b.events[5].receiptSha256="f".repeat(64),"EVENT_OR_CHAIN_MISMATCH:verify_rollback"],
 ["inconsistent release ID in event",b=>{b.events[0].releaseId=b.versions.baseline.id;rechain(b.events);},"EVENT_OR_CHAIN_MISMATCH:upload_without_promotion"]
]){
 test("fail closed: "+name,async()=>{
   const b=structuredClone(run.bundle);mutate(b);
   const r=await audit(b,key);assert.equal(r.status,"LOCAL_TRACE_BLOCKED");assert.equal(r.blocker,code);
   assert.equal(r.releaseGate,"PUBLICATION_BLOCKED");for(const [k,v] of Object.entries(FLAGS))assert.equal(r[k],v);
 });
}
