"use strict";
// Read-only replay of browser source text evidence. Never authorizes publication.
const { readFileSync }=require("node:fs");
const { join }=require("node:path");
const { createHash }=require("node:crypto");
const { isDeepStrictEqual:same }=require("node:util");
const BASE="36c1a5bc2cbcc67e3807a33cab45aed4b60eadf9";
const EXPECTED=Object.freeze([
  { role:"baseline",uuid:"ab49ab34-ff16-492a-9ef1-a4c2a56393f1",marker:"baseline-v1",traffic_percent:100,source_path:"03g18b/worker-v1.mjs",capture_path:"03g18f/captures/worker-v1.editor.txt",source_git_blob:"529665177e9d4d3b3ac20b1a2cd9b17041f6b2dd",byte_length:819,sha256:"918984a0bd822f6b456ca69980d944a625f68331ec25dc0bf135369941347280" },
  { role:"candidate",uuid:"41158c47-7a88-4b24-aebe-84c22213e434",marker:"candidate-v2",traffic_percent:0,source_path:"03g18b/worker-v2.mjs",capture_path:"03g18f/captures/worker-v2.editor.txt",source_git_blob:"780e69f07052b056842a6d8ac8107f68f263b2c0",byte_length:820,sha256:"c47b9a429908f66bc51f2df1f07a76486f430fe289c92b3b663f4ff3462ec765" }
]);
const HISTORY={"03g18d/cloudflare-preview-receipt.json":"2cabe3a46ed9f8c3044fd8f00a534de61f41d4e0","03g18e/local-trace-receipt.json":"da5b7cb0286c237f2e4184dec0ca73a9e50adbfc"};
const EXPECTED_SCOPE={worker:"lcm-release-sandbox",host:"lcm-release-sandbox.guigrigoli.workers.dev",synthetic_only:true,cloudflare_configuration_writes:0,cloudflare_traffic_changes:0,supabase_writes:0,actual_dev_changes:false,actual_prod_changes:false,users_changed:false,invites_changed:false,main_merge:false,publication_enabled:false,authorization_issued:false};
const sha256=b=>createHash("sha256").update(b).digest("hex");
const blob=b=>createHash("sha1").update(Buffer.from("blob "+b.length+"\0")).update(b).digest("hex");
const need=(value,code)=>{if(!value)throw Error(code);};
const outcome=(status,details)=>({status,releaseGate:"PUBLICATION_BLOCKED",publicationEnabled:false,authorizationIssued:false,apiArtifactAttested:false,...details});
function audit(receipt,read=path=>readFileSync(join(__dirname,"..",path))){
  try {
    need(receipt.base_commit===BASE && receipt.status==="LIVE_VERSION_SOURCE_TEXT_MATCH_VERIFIED_RAW_API_ATTESTATION_PENDING" && same(receipt.scope,EXPECTED_SCOPE) && receipt.release_gate==="PUBLICATION_BLOCKED","INVALID_SCOPE_OR_GATE");
    need(Array.isArray(receipt.versions)&&receipt.versions.length===2,"VERSION_SET_MISMATCH");
    const t={active_version_prefix:"ab49ab34",baseline:100,candidate:0};
    need(same(receipt.observed_traffic_before,t)&&same(receipt.observed_traffic_after,t),"TRAFFIC_MISMATCH");
    const d=receipt.capture_details;
    need(d.editor_text_match_only===true&&d.remote_raw_bytes_from_api===false&&d.raw_module_inventory_observed===false&&d.api_metadata_attested===false&&d.no_runtime_bytecode_attested===true,"UNSUPPORTED_ATTESTATION_CLAIM");
    for(const [path,pin] of Object.entries(HISTORY))need(blob(read(path))===pin,"HISTORY_PIN_MISMATCH");
    need(receipt.history.preview_receipt_blob===HISTORY["03g18d/cloudflare-preview-receipt.json"]&&receipt.history.local_trace_receipt_blob===HISTORY["03g18e/local-trace-receipt.json"]&&receipt.history.local_trace_artifact_is_distinct===true,"HISTORICAL_LINK_MISMATCH");
    const records=[];
    for(const e of EXPECTED){
      const v=receipt.versions.find(x=>x.role===e.role);
      need(v&&v.uuid===e.uuid&&v.prefix===e.uuid.slice(0,8)&&v.state==="Ready"&&v.source==="Dashboard"&&v.marker===e.marker&&v.traffic_percent===e.traffic_percent&&v.preview_url==="https://"+v.prefix+"-lcm-release-sandbox.guigrigoli.workers.dev","VERSION_METADATA_MISMATCH");
      need(v.source_path===e.source_path&&v.capture_path===e.capture_path&&v.source_git_blob===e.source_git_blob&&v.editor_file==="worker.js","SOURCE_PATH_OR_PIN_MISMATCH");
      const local=read(e.source_path), captured=read(e.capture_path);
      need(blob(local)===e.source_git_blob&&sha256(local)===e.sha256,"SOURCE_BLOB_MISMATCH");
      need(Buffer.isBuffer(captured)&&captured.length===e.byte_length&&captured.equals(local)&&sha256(captured)===e.sha256,"CAPTURE_BYTES_MISMATCH");
      need(v.byte_length===e.byte_length&&v.selection_characters===e.byte_length&&v.source_sha256===e.sha256&&v.capture_sha256===e.sha256&&v.exact_utf8_bytes_match===true,"HASH_RECEIPT_MISMATCH");
      records.push({role:e.role,uuid:e.uuid,sha256:e.sha256,bytes:e.byte_length,exact:true,trafficPercent:e.traffic_percent});
    }
    need(receipt.github?.institutional_main==="bff46ab11c3d136a2aaf4b49c339ffc7ca9f1015"&&receipt.github?.sandbox_main==="fe1188dea41866db08af7be0b0d0e63a57c7a0de"&&receipt.github.both_main_match_previous===true,"CANONICAL_BRANCH_MISMATCH");
    need(Array.isArray(receipt.pending)&&receipt.pending.includes("API_VERSION_MODULE_BYTES_AND_METADATA")&&receipt.pending.includes("ACTIVE_PROPOSAL_AND_INDEPENDENT_REVIEW")&&receipt.pending.includes("SPECIFIC_PRODUCTION_AUTHORIZATION"),"RELEASE_BLOCKERS_MISSING");
    return outcome("EDITOR_SOURCE_TEXT_MATCH_VERIFIED",{records,evidenceClass:"Browser clipboard UTF-8 source representation, not API raw bytes or signed runtime provenance"});
  }catch(e){return outcome("SOURCE_EVIDENCE_BLOCKED",{blocker:e.message});}
}
if(require.main===module){try{const r=audit(JSON.parse(readFileSync(join(__dirname,"source-attestation-receipt.json"),"utf8")));console.log(JSON.stringify(r,null,2));if(r.status==="SOURCE_EVIDENCE_BLOCKED")process.exitCode=2;}catch(e){console.error(e.message);process.exitCode=2;}}
module.exports={audit,EXPECTED,HISTORY};
