"use strict";

// 03G.18C: read-only cross-system evidence reconciliation.
// No network, publication route, credentials, remote client, or authorization.
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { assessRuleset } = require("../03g18/release-preflight.cjs");

const BASE = "95b5961f2c522d5f007f72545c7245a42ce136b4";
const INSTITUTION = "bff46ab11c3d136a2aaf4b49c339ffc7ca9f1015";
const SANDBOX = "fe1188dea41866db08af7be0b0d0e63a57c7a0de";
const PR_HEAD = "64de761ebc621b44fd45154126d444b4c60d864a";
const REPO = "guigrigoli-design/lcm-eceme";
const SANDBOX_REPO = "guigrigoli-design/lcm-content-sandbox";
const SCHEMA = "lcm-03g18c-read-only-observation-v1";
const PINS = Object.freeze({
  "03g17/dev-independent-review-live-receipt.json": "618a3ad4cf5484ca5be844eea348bc6eb2a96244",
  "03g18/preflight-receipt.json": "7d2395f747df781cba9e5956297d742937a2903b",
  "03g18b/cloudflare-live-rollback-receipt.json": "7afe08d5aded0aee838bd46019c1ba2adc4ef011",
  "03g18b/github-app-probe-live-receipt.json": "7909e79ce56fc32e37b90a356459c7b11b6bdc62",
  "03g18b/github-app-probe-credential-closure-receipt.json": "25778f8359ee598384998813de9aa8ecbecd94ad"
});
const MAX_AGE_MS = 15 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 60 * 1000;
const natural = value => Number.isSafeInteger(value) && value >= 0;
const object = value => value && typeof value === "object" && !Array.isArray(value);
const gitBlob = bytes => createHash("sha1").update(Buffer.from("blob " + bytes.length + "\0")).update(bytes).digest("hex");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const parse = bytes => {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0 || bytes.length > 1000000) throw Error("INVALID_EVIDENCE_BYTES");
  const decoded = JSON.parse(bytes.toString("utf8"));
  if (!object(decoded)) throw Error("INVALID_EVIDENCE_DOCUMENT");
  return decoded;
};
function readPinnedReceipts(root = join(__dirname, "..")) {
  return Object.fromEntries(Object.keys(PINS).map(path => [path, readFileSync(join(root, path))]));
}
function verifyPins(receipts) {
  if (!object(receipts) || Object.keys(receipts).length !== Object.keys(PINS).length) throw Error("RECEIPT_SET_MISMATCH");
  return Object.fromEntries(Object.entries(PINS).map(([path, expected]) => {
    if (!Object.hasOwn(receipts, path) || !Buffer.isBuffer(receipts[path]) ||
        gitBlob(receipts[path]) !== expected) throw Error("RECEIPT_PIN_MISMATCH:" + path);
    return [path, parse(receipts[path])];
  }));
}
function freshness(timestamp, now) {
  if (typeof timestamp !== "string" || !Number.isSafeInteger(now)) return false;
  const time = Date.parse(timestamp);
  return Number.isFinite(time) && now - time <= MAX_AGE_MS && time - now <= MAX_FUTURE_SKEW_MS;
}
function activeRuleset(r, id, repo) {
  const sel = r?.conditions?.ref_name;
  return r?.id === id && r.source === repo && r.source_type === "Repository" &&
    r.target === "branch" && r.enforcement === "active" &&
    Array.isArray(sel?.include) && sel.include.includes("~DEFAULT_BRANCH") &&
    Array.isArray(sel?.exclude) && sel.exclude.length === 0;
}
function verifiedJobs(jobs) {
  return Array.isArray(jobs) && jobs.length === 2 && [
    [163041764729, "offline-fixtures"], [163041821874, "live-app-probe"]
  ].every(([id, name]) => jobs.filter(j => j?.id === id && j.name === name &&
      j.status === "completed" && j.conclusion === "success").length === 1);
}
function audit({ receipts, observationBytes, now = Date.now() } = {}) {
  // Treat evidence as historical observations. Never mint authorization from them.
  const checks = [], blockers = new Set();
  const check = (id, pass, evidence, failCode, passedStatus = "VERIFIED") => {
    checks.push({ id, status: pass ? passedStatus : "BLOCKED", evidence });
    if (!pass && failCode) blockers.add(failCode);
  };
  const pending = (id, evidence, code) => { checks.push({ id, status: "PENDING", evidence }); blockers.add(code); };
  const result = () => ({
    schema: "lcm-03g18c-readiness-report-v1",
    base: BASE,
    status: "PUBLICATION_BLOCKED",
    readOnly: true,
    historicalEvidenceIsNotAuthorization: true,
    authorizationIssued: false,
    publicationEnabled: false,
    githubWriteEnabled: false,
    mergeEnabled: false,
    deploymentEnabled: false,
    productionPromotionEnabled: false,
    checks, blockers: [...blockers],
    observationSha256: Buffer.isBuffer(observationBytes) ? sha256(observationBytes) : null
  });

  let r, o;
  try { r = verifyPins(receipts); check("immutable_receipts", true, Object.keys(PINS).length + " pinned Git blobs"); }
  catch { check("immutable_receipts", false, "missing or changed receipt bytes", "RECEIPT_INTEGRITY_UNCONFIRMED"); return result(); }
  try { o = parse(observationBytes); }
  catch { check("read_only_observation", false, "invalid observation document", "OBSERVATION_INVALID"); return result(); }

  const d = o.dev, g = o.github;
  const sourceOk = o.schema === SCHEMA && o.source === "github-connector-and-supabase-dev-read-only" &&
    d?.project === "LCM-ECEME-DEV" && d?.access === "read_only";
  check("read_only_observation", sourceOk, "DEV aggregate SELECT and GitHub reads; not an authenticated release grant", "OBSERVATION_SCOPE_UNCONFIRMED");
  const isFresh = sourceOk && freshness(o.observed_at_utc, now) && freshness(d.observed_at_utc, now);
  check("observation_freshness", isFresh, "15-minute maximum age; no future timestamp beyond 60 seconds", "REFRESH_OBSERVATIONS_REQUIRED");

  const historicalReview = r["03g17/dev-independent-review-live-receipt.json"];
  const release = r["03g18/preflight-receipt.json"];
  const worker = r["03g18b/cloudflare-live-rollback-receipt.json"];
  const app = r["03g18b/github-app-probe-live-receipt.json"];
  const cleanup = r["03g18b/github-app-probe-credential-closure-receipt.json"];
  const reviewOk = historicalReview.status === "LIVE_INDEPENDENT_APPROVAL_AND_REJECTION_VERIFIED_TEMPORARY_ACCESS_REVOKED" &&
    historicalReview.scope === "DEV ONLY" && historicalReview.authentication?.totpVerified === true &&
    historicalReview.authentication?.reviewerSessionClosed === true &&
    historicalReview.tests?.length === 2 && ["approved", "rejected"].every(state =>
      historicalReview.tests.filter(x => x.decision === state && x.reviewerDistinctFromAuthor === true &&
        x.canonicalComparisonVerified === true && x.draftArchived === true).length === 1) &&
    historicalReview.restoration?.activeAdministrators === 1 && historicalReview.publicationPerformed === false;
  check("dev_editorial_review_technical", reviewOk, "03G.17U.1 distinct actor, MFA, approve/reject; synthetic drafts archived", "DEV_TECHNICAL_REVIEW_UNCONFIRMED", "HISTORICAL_PASS");

  const countsOk = sourceOk && isFresh && ["auth_users","active_administrators","administrator_profiles","drafts","active_drafts","approved_proposals","rejected_proposals","active_approved_proposals","invite_attempt_records"].every(k => natural(d[k]));
  const adminOk = countsOk && d.active_administrators === 1 && d.administrator_profiles === 1 &&
    d.single_administrator_index === historicalReview.restoration.singleAdministratorIndex;
  check("dev_single_admin_restored", adminOk, "single active administrator and original unique index", "DEV_ADMIN_RESTRICTION_UNCONFIRMED");
  const preservationOk = countsOk && d.auth_users === historicalReview.restoration.authUsers &&
    d.drafts === historicalReview.restoration.drafts && d.invite_attempt_records === historicalReview.restoration.inviteAttempts;
  check("dev_preservation_counts", preservationOk, "auth users, drafts, invite-attempt counts compared to 03G.17U.1; not user-by-user attestation", "DEV_COUNTS_DRIFT_OR_UNCONFIRMED");
  check("no_active_approved_proposal", countsOk && d.active_approved_proposals === 0 && d.active_drafts === 0,
    "historical approved test is not eligible; positive counts would still need proposal-specific evidence", "DEV_PROPOSAL_STATE_REQUIRES_RECONCILIATION");
  pending("real_active_editorial_approval", "requires exact active draft/version, canonical base, plan digest, author and independent reviewer", "ACTIVE_EDITORIAL_APPROVAL_REQUIRED");
  const syntheticPass = release.local_rehearsal?.tests === 56 && release.local_rehearsal?.passed === 56 &&
    release.local_rehearsal?.failed === 0 && release.local_rehearsal.all_external_effects_disabled === true;
  check("signed_synthetic_sequence", syntheticPass, "03G.18A six-stage simulation only", "SYNTHETIC_REHEARSAL_UNCONFIRMED", "HISTORICAL_PASS");

  const headsIntact = sourceOk && isFresh && g?.institutional_main === INSTITUTION && g.sandbox_main === SANDBOX && g.candidate_head === BASE;
  check("canonical_heads", headsIntact, "both main branches and candidate base match pinned SHAs", "CANONICAL_HEAD_DRIFT_OR_UNCONFIRMED");

  const appOk = app.scope?.repository === SANDBOX_REPO && app.scope.repository_id === 1489289295 &&
    app.tests?.outside_repository_token_request?.repository_id === 1137151282 &&
    app.tests.outside_repository_token_request.rejected === true && app.tests.outside_repository_token_request.http === 422 &&
    app.tests?.protected_main_direct_update?.rejected === true && app.tests.protected_main_direct_update.http === 422 &&
    app.tests.protected_main_direct_update.baseline === SANDBOX && app.tests.protected_main_direct_update.after === SANDBOX &&
    app.tests?.synthetic_draft_pr?.head_sha === PR_HEAD && app.tests.synthetic_draft_pr.author === "lcm-content-sandbox[bot]" &&
    app.tests.synthetic_draft_pr.draft === true && app.tests.synthetic_draft_pr.merged === false &&
    verifiedJobs(app.run?.jobs) && app.run.id === 52683115630;
  check("sandbox_app_authenticated_historical", appOk, "scoped App, outside token denied, direct main update denied, draft PR created", "APP_LIVE_PROBE_UNCONFIRMED", "HISTORICAL_PASS");
  const pr = g?.pr;
  const prOk = sourceOk && isFresh && pr?.number === 148 && pr.head_sha === PR_HEAD &&
    pr.head === "dev/03g18b5-app-proposal-52683115630-1" && pr.base === "main" &&
    pr.draft === true && pr.merged === false && pr.state === "open" &&
    ["ghost", "lcm-content-sandbox[bot]"].includes(pr.author) && verifiedJobs(g.jobs);
  check("sandbox_pr_and_checks_preserved", prOk, "PR #148 remains draft/unmerged, probe CI success; ghost after App deletion is not fresh identity proof", "SANDBOX_PR_OR_CI_DRIFT");

  const closed = cleanup.app?.id === app.scope.app_id &&
    cleanup.app.installation_id === app.scope.installation_id && cleanup.app.registered_app_list_absent === true &&
    cleanup.app.installation_list_absent === true && cleanup.credential_cleanup?.environment_secret_absent === true &&
    cleanup.credential_cleanup.installation_token_revoked_previous_run_http === 204 &&
    cleanup.credential_cleanup.private_key_invalidated_by_app_removal === true &&
    cleanup.environment?.prevent_self_review === true && cleanup.environment.administrator_bypass === false &&
    cleanup.environment.secrets === 0;
  check("temporary_app_credential_closed", closed, "03G.18B.5 closure: App and installation absent, token revoked, secret removed; JWT replay and physical file erasure not verified", "APP_CREDENTIAL_CLOSURE_UNCONFIRMED", "HISTORICAL_PASS");
  pending("operational_app", "experimental App deleted by authorization; future dedicated identity/authentication separately authorized", "OPERATIONAL_APP_NOT_PROVISIONED");
  pending("app_merge_denial", "direct main update denial is not an actual negative test of the pull-request merge endpoint", "APP_MERGE_DENIAL_NOT_TESTED");

  const rulesets = Array.isArray(g?.rulesets) ? g.rulesets : [];
  const only = id => rulesets.filter(x => x?.id === id).length === 1 ? rulesets.find(x => x.id === id) : null;
  const institutionalRule = only(29071390);
  const policy = assessRuleset(institutionalRule);
  const policyObserved = sourceOk && isFresh && activeRuleset(institutionalRule, 29071390, REPO);
  check("institutional_ruleset_read", policyObserved, "observed ruleset 29071390 (not full effective-protection inventory)", "INSTITUTIONAL_RULESET_UNCONFIRMED");
  const institutionalPolicyOk = policyObserved && policy.status === "CANDIDATE_POLICY_MATCH";
  check("institutional_candidate_policy", institutionalPolicyOk, "existing 03G.18A assessor; at least one approval, last-push approval and strict checks", "INSTITUTIONAL_APPROVAL_POLICY_BLOCKED");
  if (policyObserved) for (const code of policy.blockers) blockers.add(code);
  const sr = only(29073036), hu = only(29074589);
  const humanBypass = hu?.bypass_actors;
  const sandboxOk = sourceOk && isFresh && activeRuleset(sr, 29073036, SANDBOX_REPO) &&
    activeRuleset(hu, 29074589, SANDBOX_REPO) && Array.isArray(sr.bypass_actors) && sr.bypass_actors.length === 0 &&
    Array.isArray(sr.rules) && sr.rules.some(x => x?.type === "required_status_checks" && x.parameters?.strict_required_status_checks_policy === true &&
      Array.isArray(x.parameters.required_status_checks) && ["sandbox-core","sandbox-journal"].every(context =>
        x.parameters.required_status_checks.filter(c => c?.context === context && c.integration_id === 15368).length === 1)) &&
    Array.isArray(hu.rules) && hu.rules.some(x => x?.type === "update") && Array.isArray(humanBypass) && humanBypass.length === 1 &&
    humanBypass[0]?.actor_type === "User" && humanBypass[0].bypass_mode === "pull_request";
  check("sandbox_rulesets_observed", sandboxOk, "strict sandbox checks and human-only PR update bypass; not real merge denial", "SANDBOX_RULESET_UNCONFIRMED");
  pending("independent_github_review", "no substantive independent GitHub review on current release; owner technical approval is not equivalent", "INDEPENDENT_GITHUB_REVIEW_REQUIRED");
  pending("effective_protection", "individual rulesets observed; complete effective enforcement has not been established", "EFFECTIVE_PROTECTION_UNCONFIRMED");

  const w = worker.cloudflare;
  const rollbackOk = worker.scope?.production_worker_changed === false && worker.scope?.existing_workers_changed === false &&
    w?.worker === "lcm-release-sandbox" && w.host === "lcm-release-sandbox.guigrigoli.workers.dev" && w.new_worker_only === true &&
    w.custom_domains === 0 && w.institutional_routes === 0 && w.candidate?.saved_without_promotion === true &&
    w.candidate.baseline_traffic_percent_after_save === 100 &&
    w.promotion?.configured_traffic_percent === 100 && w.promotion.actual_endpoint_match === true &&
    w.rollback?.configured_traffic_percent === 100 && w.rollback.actual_endpoint_match === true &&
    w.rollback.to === w.baseline?.version && w.rollback.endpoint_marker === w.baseline.marker;
  check("isolated_worker_rollback_historical", rollbackOk, "manual isolated synthetic upload, promotion and rollback observed; no current Worker read", "SANDBOX_WORKER_ROLLBACK_UNCONFIRMED", "HISTORICAL_PASS");
  pending("private_candidate_preview", "prior dashboard preview displayed initial content, not candidate; private preview not verified", "PRIVATE_PREVIEW_REQUIRED");
  pending("artifact_attestation", "full deployment UUIDs, signed metadata and independent remote artifact SHA-256 not verified", "DEPLOYMENT_ATTESTATION_REQUIRED");
  pending("cross_system_reconciliation", "individual tests did not bind one approved proposal to PR, merged commit, build, preview and Worker deployment", "INTEGRATED_RELEASE_REHEARSAL_REQUIRED");
  pending("specific_production_authorization", "separate authorization required for each merge, upload, promotion and rollback; no such authorization in these receipts", "PRODUCTION_AUTHORIZATION_REQUIRED");
  return result();
}
if (require.main === module) {
  if (process.argv.length !== 3) { console.error("Usage: node 03g18c/release-readiness.cjs observation.json"); process.exitCode = 2; }
  else {
    try {
      const out = audit({receipts:readPinnedReceipts(),observationBytes:readFileSync(process.argv[2])});
      console.log(JSON.stringify(out,null,2));
      // All current results are intentionally blocked: a nonzero gate result.
      process.exitCode = 2;
    } catch { console.error("READ_ONLY_EVIDENCE_UNAVAILABLE"); process.exitCode = 2; }
  }
}
module.exports = { BASE, PINS, gitBlob, readPinnedReceipts, freshness, audit };
