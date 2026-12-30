"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { audit, readPinnedReceipts, PINS, freshness, gitBlob } = require("./release-readiness.cjs");

const bytes = readFileSync(join(__dirname, "read-only-observation.json"));
const original = JSON.parse(bytes);
const at = Date.parse(original.observed_at_utc) + 1000;
const receipts = readPinnedReceipts();
const run = (change = () => {}, now = at) => {
  const o = structuredClone(original);
  change(o);
  return audit({ receipts, observationBytes: Buffer.from(JSON.stringify(o)), now });
};
const has = (r, code) => assert.ok(r.blockers.includes(code), code);
const status = (r, id) => r.checks.find(c => c.id === id)?.status;
const locked = r => {
  assert.equal(r.status, "PUBLICATION_BLOCKED");
  for (const field of ["authorizationIssued","publicationEnabled","githubWriteEnabled","mergeEnabled","deploymentEnabled","productionPromotionEnabled"]) assert.equal(r[field], false, field);
};
test("all five historical receipt Git blobs match pinned bytes", () => {
  for (const [p,h] of Object.entries(PINS)) assert.equal(gitBlob(receipts[p]),h);
});
test("actual observation replay: historical and read-only evidence are distinct; release remains blocked", () => {
  const r = run(); locked(r);
  for (const id of ["dev_editorial_review_technical","signed_synthetic_sequence","sandbox_app_authenticated_historical","temporary_app_credential_closed","isolated_worker_rollback_historical"]) assert.equal(status(r,id),"HISTORICAL_PASS");
  for (const id of ["dev_single_admin_restored","dev_preservation_counts","canonical_heads","sandbox_pr_and_checks_preserved","sandbox_rulesets_observed"]) assert.equal(status(r,id),"VERIFIED");
  for (const code of ["ACTIVE_EDITORIAL_APPROVAL_REQUIRED","APP_MERGE_DENIAL_NOT_TESTED","INDEPENDENT_GITHUB_APPROVAL_REQUIRED","LAST_PUSH_APPROVAL_REQUIRED","UP_TO_DATE_BRANCH_REQUIRED","PRIVATE_PREVIEW_REQUIRED","DEPLOYMENT_ATTESTATION_REQUIRED","INTEGRATED_RELEASE_REHEARSAL_REQUIRED","PRODUCTION_AUTHORIZATION_REQUIRED"]) has(r,code);
});
for (const path of Object.keys(PINS)) {
  test("rejects changed historical receipt: " + path, () => {
    const r = audit({receipts:{...receipts,[path]:Buffer.concat([receipts[path],Buffer.from(" ")])},observationBytes:bytes,now:at}); locked(r); has(r,"RECEIPT_INTEGRITY_UNCONFIRMED");
    assert.equal(r.checks.length,1);
  });
}
test("rejects missing receipt", () => {const r=audit({receipts:{},observationBytes:bytes,now:at});locked(r);has(r,"RECEIPT_INTEGRITY_UNCONFIRMED");});
test("rejects malformed snapshot",()=>{const r=audit({receipts,observationBytes:Buffer.from("{"),now:at});locked(r);has(r,"OBSERVATION_INVALID");});
test("rejects stale read-only observations even if history is valid",()=>{const r=run(()=>{},at+16*60*1000);locked(r);has(r,"REFRESH_OBSERVATIONS_REQUIRED");has(r,"CANONICAL_HEAD_DRIFT_OR_UNCONFIRMED");});
test("rejects future snapshots and malformed time",()=>{assert.equal(freshness(new Date(at+61000).toISOString(),at),false);assert.equal(freshness("invalid",at),false);});
test("rejects swapped DEV project",()=>{const r=run(o=>{o.dev.project="LCM-ECEME-PROD"});locked(r);has(r,"OBSERVATION_SCOPE_UNCONFIRMED");});
test("rejects DEV change to administrator count or index",()=>{const r=run(o=>{o.dev.active_administrators=2;o.dev.single_administrator_index=null});locked(r);has(r,"DEV_ADMIN_RESTRICTION_UNCONFIRMED");});
test("flags changes in users, drafts and invite attempt counts",()=>{const r=run(o=>{o.dev.auth_users++;o.dev.invite_attempt_records++});locked(r);has(r,"DEV_COUNTS_DRIFT_OR_UNCONFIRMED");});
test("positive active approval count does not create a release grant",()=>{const r=run(o=>{o.dev.active_drafts=1;o.dev.active_approved_proposals=1});locked(r);has(r,"DEV_PROPOSAL_STATE_REQUIRES_RECONCILIATION");has(r,"ACTIVE_EDITORIAL_APPROVAL_REQUIRED");});
for (const key of ["institutional_main","sandbox_main","candidate_head"]) test("rejects head drift: "+key,()=>{const r=run(o=>{o.github[key]="a".repeat(40)});locked(r);has(r,"CANONICAL_HEAD_DRIFT_OR_UNCONFIRMED");});
test("rejects changed PR head, non-draft or merged PR",()=>{for(const delta of [{head_sha:"b".repeat(40)},{draft:false},{merged:true}]){const r=run(o=>Object.assign(o.github.pr,delta));locked(r);has(r,"SANDBOX_PR_OR_CI_DRIFT");}});
test("ghost is evidence of historical preservation, never a new authenticated authorization",()=>{const r=run(o=>{o.github.pr.author="ghost"});locked(r);assert.equal(status(r,"sandbox_pr_and_checks_preserved"),"VERIFIED");has(r,"OPERATIONAL_APP_NOT_PROVISIONED");});
test("rejects identity different from historical bot or ghost",()=>{const r=run(o=>{o.github.pr.author="other-user"});locked(r);has(r,"SANDBOX_PR_OR_CI_DRIFT");});
test("rejects failed, missing or duplicated CI job",()=>{for(const change of [o=>{o.github.jobs[0].conclusion="failure"},o=>{o.github.jobs.pop()},o=>{o.github.jobs[1]=o.github.jobs[0]}]){const r=run(change);locked(r);has(r,"SANDBOX_PR_OR_CI_DRIFT");}});
test("missing or malformed rulesets do not pass",()=>{for(const rulesets of [null, [], original.github.rulesets.map(r=>({...r,rules:{}}))]){const r=run(o=>{o.github.rulesets=rulesets});locked(r);has(r,"SANDBOX_RULESET_UNCONFIRMED");has(r,"INSTITUTIONAL_APPROVAL_POLICY_BLOCKED");}});
test("duplicate ruleset IDs fail closed",()=>{const r=run(o=>{o.github.rulesets.push(o.github.rulesets[0])});locked(r);has(r,"INSTITUTIONAL_RULESET_UNCONFIRMED");});
test("rejects any App bypass pretending to be human only",()=>{const r=run(o=>{o.github.rulesets.find(r=>r.id===29074589).bypass_actors[0].actor_type="Integration"});locked(r);has(r,"SANDBOX_RULESET_UNCONFIRMED");});
test("strong hypothetical institutional policy still issues no authorization",()=>{
  const r=run(o=>{const rule=o.github.rulesets.find(r=>r.id===29071390);const p=rule.rules.find(r=>r.type==="pull_request").parameters; p.required_approving_review_count=1;p.require_last_push_approval=true;rule.rules.find(r=>r.type==="required_status_checks").parameters.strict_required_status_checks_policy=true;});
  locked(r);assert.equal(status(r,"institutional_candidate_policy"),"VERIFIED");has(r,"INDEPENDENT_GITHUB_REVIEW_REQUIRED");has(r,"EFFECTIVE_PROTECTION_UNCONFIRMED");
});
test("supplied claim of publication authorization cannot turn a report into a release grant",()=>{const r=run(o=>{o.authorizationIssued=true;o.publicationEnabled=true;o.productionPromotionEnabled=true;});locked(r);has(r,"PRODUCTION_AUTHORIZATION_REQUIRED");});
