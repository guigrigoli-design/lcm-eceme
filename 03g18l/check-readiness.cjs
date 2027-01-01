'use strict';
// Offline consistency check ONLY. Never issues a release authorization.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const manifestPath = path.join(__dirname, 'readiness-manifest.json');
const expectedGates = [
  "ACTIVE_EDITORIAL_APPROVAL_REQUIRED",
  "OPERATIONAL_APP_NOT_PROVISIONED",
  "APP_MERGE_DENIAL_NOT_TESTED",
  "INSTITUTIONAL_APPROVAL_POLICY_BLOCKED",
  "INDEPENDENT_GITHUB_APPROVAL_REQUIRED",
  "LAST_PUSH_APPROVAL_REQUIRED",
  "UP_TO_DATE_BRANCH_REQUIRED",
  "INDEPENDENT_GITHUB_REVIEW_REQUIRED",
  "EFFECTIVE_PROTECTION_UNCONFIRMED",
  "PRIVATE_PREVIEW_REQUIRED",
  "DEPLOYMENT_ATTESTATION_REQUIRED",
  "INTEGRATED_RELEASE_REHEARSAL_REQUIRED",
  "PRODUCTION_AUTHORIZATION_REQUIRED"
];
const expectedEvidence = [
  "17U1",
  "18A",
  "18B5",
  "18C",
  "18C_OBSERVATION",
  "18D",
  "18E",
  "18F",
  "18F1",
  "18G",
  "18H",
  "18I",
  "18J",
  "17_BRIDGE",
  "17_CANONICAL_AUTH",
  "18K"
];
const expectedScope = [
  "institutionalMainModified",
  "sandboxMainModified",
  "productionMutated",
  "devDatabaseMutated",
  "usersMutated",
  "invitesMutated",
  "privilegesMutated",
  "credentialsProvisioned",
  "releaseWorkflowAdded"
];
const sha = /^[a-f0-9]{40}$/;
function validate(m) {
  assert.equal(m.schema, 'lcm-03g18l-readiness-manifest-v1');
  assert.equal(m.status, 'PUBLICATION_BLOCKED');
  assert.equal(m.publicationEnabled, false);
  assert.equal(m.authorizationIssued, false);
  assert.equal(m.readOnlyAudit, true);
  assert.deepEqual(Object.keys(m.scope).sort(), [...expectedScope].sort());
  assert.ok(Object.values(m.scope).every(v => v === false));
  assert.deepEqual(m.gates.map(g=>g.id).sort(), [...expectedGates].sort());
  assert.deepEqual(m.evidence.map(e=>e.id).sort(), [...expectedEvidence].sort());
  for (const e of m.evidence) {
    assert.ok(e.verified === true && sha.test(e.commit) && sha.test(e.blob));
    assert.ok(e.path.startsWith('03g') && !e.path.includes('..'));
    assert.ok(['guigrigoli-design/lcm-eceme','guigrigoli-design/lcm-content-sandbox'].includes(e.repository));
  }
  const evidenceIds = new Set(expectedEvidence);
  for (const g of m.gates) {
    assert.ok(g.status === 'OPEN' || g.status === 'PARTIAL');
    assert.equal(g.release_blocking, true);
    assert.ok(evidenceIds.has(g.evidence_id));
    assert.ok(g.closure.length > 0);
  }
  const p = m.baseline.publicBrowser;
  assert.equal(p.total, 65);
  assert.deepEqual(p.domains, {'1':24,'2':19,'3':22});
  assert.equal(p.legacySubareaIdCount, 0);
  assert.equal(p.researcherAuthenticationTested, false);
  assert.ok(sha.test(m.baseline.canonical.commit));
  assert.ok(sha.test(m.baseline.sandbox.commit));
  const recheck = m.baseline.administrativeDev.sourceBlobRecheck;
  assert.equal(recheck.length, 11);
  assert.equal(new Set(recheck.map(x => x.path)).size, 11);
  assert.ok(recheck.every(x => x.match === true && sha.test(x.expected) && x.main === x.expected && x.source === x.expected));
  assert.equal(m.baseline.administrativeDev.explicitSnapshotRebaseRequired, true);
  assert.deepEqual([...m.baseline.pilot.allowedFiles].sort(), ['data_events.json','data_news.json']);
  assert.equal(m.observations.dev.activeApprovedProposals, 0);
  assert.equal(m.observations.dev.activeAdministrators, 1);
  assert.equal(m.observations.dev.originalSingleAdministratorIndexRestored, true);
  assert.equal(m.observations.production.freshSQL, 'UNAVAILABLE');
  assert.ok(m.additionalPrerequisites.some(x=>x.id==='FRESH_PRODUCTION_SQL'&&x.status==='OPEN'));
  assert.ok(m.sequence.some(x=>x.requiresHumanReviewer===true));
  return 'DOCUMENTATION_CONSISTENT_PUBLICATION_BLOCKED';
}
function run() {
  const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(validate(m), 'DOCUMENTATION_CONSISTENT_PUBLICATION_BLOCKED');
  const cases = [
    ['publication flag', x=>x.publicationEnabled=true],
    ['authorization flag', x=>x.authorizationIssued=true],
    ['scope mutation', x=>x.scope.productionMutated=true],
    ['missing gate', x=>x.gates.pop()],
    ['duplicate gate', x=>x.gates[1].id=x.gates[0].id],
    ['closed gate claim', x=>x.gates[0].status='CLOSED'],
    ['nonblocking claim', x=>x.gates[0].release_blocking=false],
    ['unverified evidence', x=>x.evidence[0].verified=false],
    ['wrong evidence reference', x=>x.gates[0].evidence_id='missing'],
    ['canonical mismatch', x=>x.baseline.administrativeDev.sourceBlobRecheck[0].source='0'.repeat(40)],
    ['expanded pilot', x=>x.baseline.pilot.allowedFiles.push('data_publications.json')],
    ['falsely fresh SQL', x=>x.observations.production.freshSQL='VERIFIED'],
    ['researcher auth claim', x=>x.baseline.publicBrowser.researcherAuthenticationTested=true],
    ['active approved candidate claim', x=>x.observations.dev.activeApprovedProposals=1],
  ];
  for (const [name, change] of cases) {
    const copy=JSON.parse(JSON.stringify(m));
    change(copy);
    assert.throws(()=>validate(copy), undefined, name);
  }
  console.log(JSON.stringify({status:validate(m),checks:cases.length+1,passed:cases.length+1,networkCalls:0,publicationEnabled:false}));
}
if (require.main===module) run();
module.exports={validate};
