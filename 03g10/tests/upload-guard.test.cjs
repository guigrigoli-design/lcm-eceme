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
