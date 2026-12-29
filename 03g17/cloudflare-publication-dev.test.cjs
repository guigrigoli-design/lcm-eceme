"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),path=require("node:path");
const {guard,safeEnv,validateConfig,uploadArgs}=require("./cloudflare-publication-dev.cjs");
const head="1".repeat(40),env={WORKERS_CI:"1",WORKERS_CI_BRANCH:"integration/03g9a-dev-functional",WORKERS_CI_COMMIT_SHA:head,LCM_DEV_CLOUDFLARE_BUILD:"explicit-private-dev-only",LCM_DEV_PUBLISHABLE_KEY:"sb_publishable_"+ "x".repeat(32),CLOUDFLARE_API_TOKEN:"dummy-token"};
test("guard refuses wrong branch/account/runtime or unexpected temporary upload secret",()=>{
 assert(guard(env,head,"22.16.0"));
 for(const patch of [{WORKERS_CI:"0"},{WORKERS_CI_BRANCH:"main"},{WORKERS_CI_COMMIT_SHA:"2".repeat(40)},{LCM_DEV_CLOUDFLARE_BUILD:"no"},{LCM_DEV_PUBLICATION_UPLOAD_HMAC:"c".repeat(64)},{LCM_DEV_CANONICAL_GITHUB_READ_TOKEN:"synthetic"},{LCM_DEV_PUBLISHABLE_KEY:"service-role"},{CLOUDFLARE_ACCOUNT_ID:"wrong"}])assert.throws(()=>guard({...env,...patch},head,"22.16.0"));
 assert.throws(()=>guard(env,head,"24.0.0"));
});
test("upstream commands receive neither HMAC nor API token",()=>{const s=safeEnv(env,"/tmp/lcm");assert(!Object.keys(s).some(k=>/HMAC|TOKEN|PUBLISHABLE_KEY|WORKERS_CI/.test(k)));});
test("only versions upload preserving pre-existing secrets and DEV name",()=>{const a=uploadArgs();assert.deepEqual(a.slice(4,7),["wrangler","versions","upload"]);assert(a.includes("lcm-eceme-dev"));assert(a.includes("--strict"));assert(!a.includes("--secrets-file")&&a.includes("--keep-vars"));assert(!a.includes("deploy")&&!a.includes("lcm-eceme-prod"));});
test("real config rejects route, preview, PROD or any unexpected binding",()=>{const c={name:"lcm-eceme-dev",main:"worker-dev.mjs",assets:{directory:"./dist-auth-preview",binding:"ASSETS",run_worker_first:["/api","/api/*"]},workers_dev:true,preview_urls:false,vars:{LCM_DEV_PUBLICATION_MODE:"explicit-dev-review-only-v1"},keep_vars:true,secrets:{required:["LCM_ACCESS_ALLOWED_EMAIL","LCM_ACCESS_AUDIENCE","LCM_ACCESS_TEAM_ORIGIN","LCM_DEV_PUBLISHABLE_KEY","LCM_DEV_SNAPSHOT_DIGEST","LCM_DEV_DRAFT_HMAC_SECRET","LCM_DEV_PUBLICATION_HMAC_SECRET","LCM_DEV_CANONICAL_GITHUB_READ_TOKEN"]}};assert.doesNotThrow(()=>validateConfig(c));for(const patch of [{name:"lcm-eceme-prod"},{preview_urls:true},{route:"cienciasmilitares.org/*"},{vars:{LCM_DEV_PUBLICATION_MODE:"disabled"}},{secrets:{required:[]}}])assert.throws(()=>validateConfig({...c,...patch}));});
test("build child environment excludes runtime GitHub token even if erroneously supplied",()=>{
 const s=safeEnv({...env,LCM_DEV_CANONICAL_GITHUB_READ_TOKEN:"synthetic-not-a-secret"},"/tmp/lcm");
 assert(!Object.hasOwn(s,"LCM_DEV_CANONICAL_GITHUB_READ_TOKEN"));
});
