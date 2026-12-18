"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),{guard,isolated,uploadArgs,branch,account}=require("../cloudflare-prod-admin.cjs");
const head="a".repeat(40),env={WORKERS_CI:"1",WORKERS_CI_BRANCH:branch,WORKERS_CI_COMMIT_SHA:head,LCM_PROD_ADMIN_CLOUDFLARE:"explicit-dedicated-prod-admin-only",LCM_PROD_PUBLISHABLE_KEY:"sb_publishable_fixture_only_not_real",CLOUDFLARE_ACCOUNT_ID:account,LCM_PROD_SNAPSHOT_DIGEST:"d".repeat(64)};
test("dedicated private runner refuses other branches, accounts, and synthetic or absent public key",()=>{
 assert(guard(env,head,"22.0.0"));
 for(const patch of [{WORKERS_CI:"0"},{WORKERS_CI_BRANCH:"main"},{WORKERS_CI_COMMIT_SHA:"b".repeat(40)},{LCM_PROD_ADMIN_CLOUDFLARE:""},{CLOUDFLARE_ACCOUNT_ID:"wrong"},{LCM_PROD_PUBLISHABLE_KEY:"sb_publishable_SYNTHETIC_PROD_CI_ONLY"},{LCM_PROD_PUBLISHABLE_KEY:""},{LCM_PROD_SNAPSHOT_DIGEST:""}])assert.throws(()=>guard({...env,...patch},head,"22.0.0"));
 assert.throws(()=>guard(env,head,"20.0.0"));
 const safe=isolated({...env,CLOUDFLARE_API_TOKEN:"not-a-token",LCM_PROD_DRAFT_HMAC_SECRET:"not-a-secret"},"/tmp/private");assert(!safe.CLOUDFLARE_API_TOKEN&&!safe.LCM_PROD_DRAFT_HMAC_SECRET&&!safe.LCM_PROD_PUBLISHABLE_KEY);
 const args=uploadArgs();assert(args.includes("versions")&&args.includes("upload")&&args.includes("lcm-eceme-admin-prod")&&!args.includes("deploy")&&!args.includes("lcm-eceme-prod"));
});

test("GitHub upload guard admits only the dedicated repository, branch, push, scoped-token slot, and approved mode",()=>{
 const gh={...env,WORKERS_CI:undefined,GITHUB_ACTIONS:"true",GITHUB_REPOSITORY:"guigrigoli-design/lcm-eceme",GITHUB_REPOSITORY_ID:"1137151282",GITHUB_REF:"refs/heads/"+branch,GITHUB_SHA:head,GITHUB_EVENT_NAME:"push",LCM_PROD_ADMIN_GITHUB_CI:"explicit-worker-scoped-upload-only",CLOUDFLARE_API_TOKEN:"fixture-token-only-not-real"};
 assert(guard(gh,head,"22.0.0"));
 for(const patch of [{GITHUB_REPOSITORY:"other/repo"},{GITHUB_REPOSITORY_ID:"wrong"},{GITHUB_REF:"refs/heads/main"},{GITHUB_SHA:"b".repeat(40)},{GITHUB_EVENT_NAME:"pull_request"},{LCM_PROD_ADMIN_GITHUB_CI:""},{CLOUDFLARE_API_TOKEN:""},{CF_API_TOKEN:"fixture"},{WORKERS_CI:"1"}])assert.throws(()=>guard({...gh,...patch},head,"22.0.0"));
});

test("only explicitly selected placeholder reconciliation omits strict; both modes retain secrets and only upload",()=>{
 const standard=uploadArgs(),override=uploadArgs(true);
 assert(standard.includes("--strict"));assert(!override.includes("--strict"));assert.deepEqual(override,standard.filter(x=>x!=="--strict"));
 for(const args of [standard,override])assert(args.includes("--keep-vars")&&args.includes("versions")&&args.includes("upload")&&!args.includes("deploy"));
});
