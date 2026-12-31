"use strict";
const {test}=require("node:test"), assert=require("node:assert/strict");
const {readFileSync}=require("node:fs"),{join}=require("node:path");
const {audit}=require("./verify-source-attestation.cjs");
const receipt=JSON.parse(readFileSync(join(__dirname,"source-attestation-receipt.json"),"utf8"));
const read=p=>readFileSync(join(__dirname,"..",p));
test("two exact source captures, full UUIDs, no publication",()=>{
 const r=audit(receipt);assert.equal(r.status,"EDITOR_SOURCE_TEXT_MATCH_VERIFIED");
 assert.equal(r.records.length,2);assert.equal(r.apiArtifactAttested,false);
 assert.equal(r.releaseGate,"PUBLICATION_BLOCKED");assert.equal(r.publicationEnabled,false);
});
for(const [label,mutate,expected] of [
 ["real Worker",r=>r.scope.worker="lcm-eceme-prod","INVALID_SCOPE_OR_GATE"],
 ["publication enabled",r=>r.scope.publication_enabled=true,"INVALID_SCOPE_OR_GATE"],
 ["unconfirmed raw API bytes",r=>r.capture_details.remote_raw_bytes_from_api=true,"UNSUPPORTED_ATTESTATION_CLAIM"],
 ["runtime attestation",r=>r.capture_details.no_runtime_bytecode_attested=false,"UNSUPPORTED_ATTESTATION_CLAIM"],
 ["missing version",r=>r.versions.pop(),"VERSION_SET_MISMATCH"],
 ["truncated identifier",r=>r.versions[1].uuid="41158c47","VERSION_METADATA_MISMATCH"],
 ["wrong preview host",r=>r.versions[0].preview_url="https://example.invalid","VERSION_METADATA_MISMATCH"],
 ["candidate got traffic",r=>r.observed_traffic_after.candidate=10,"TRAFFIC_MISMATCH"],
 ["wrong source path",r=>r.versions[0].source_path="03g18b/worker-v2.mjs","SOURCE_PATH_OR_PIN_MISMATCH"],
 ["changed claimed SHA256",r=>r.versions[1].capture_sha256="0".repeat(64),"HASH_RECEIPT_MISMATCH"],
 ["lost prior evidence",r=>r.history.local_trace_receipt_blob="0".repeat(40),"HISTORICAL_LINK_MISMATCH"],
 ["conflated local artifact with remote",r=>r.history.local_trace_artifact_is_distinct=false,"HISTORICAL_LINK_MISMATCH"],
 ["main drift",r=>r.github.both_main_match_previous=false,"CANONICAL_BRANCH_MISMATCH"],
 ["review requirement removed",r=>r.pending=r.pending.filter(x=>x!=="ACTIVE_PROPOSAL_AND_INDEPENDENT_REVIEW"),"RELEASE_BLOCKERS_MISSING"]
])test("fails closed: "+label,()=>{const r=structuredClone(receipt);mutate(r);const status=audit(r);assert.equal(status.blocker,expected);assert.equal(status.releaseGate,"PUBLICATION_BLOCKED");assert.equal(status.authorizationIssued,false);});
for(const [target,expected] of [
 ["03g18b/worker-v1.mjs","SOURCE_BLOB_MISMATCH"],
 ["03g18f/captures/worker-v2.editor.txt","CAPTURE_BYTES_MISMATCH"],
 ["03g18d/cloudflare-preview-receipt.json","HISTORY_PIN_MISMATCH"]
])test("altered actual bytes: "+target,()=>{const r=audit(receipt,p=>p===target?Buffer.concat([read(p),Buffer.from(" ")]):read(p));assert.equal(r.blocker,expected);assert.equal(r.publicationEnabled,false);});
