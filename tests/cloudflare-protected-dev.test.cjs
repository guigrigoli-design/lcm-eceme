"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {guard,isolatedEnv,uploadArgs,branch,account}=require("../scripts/cloudflare-protected-dev.cjs");
const head="a".repeat(40),env={WORKERS_CI:"1",WORKERS_CI_BRANCH:branch,LCM_DEV_CLOUDFLARE_BUILD:"explicit-private-dev-only",WORKERS_CI_COMMIT_SHA:head,LCM_DEV_PUBLISHABLE_KEY:"sb_publishable_"+"x".repeat(24),CLOUDFLARE_ACCOUNT_ID:account};
test("Cloudflare upload only accepts explicit protected DEV build with matching branch, SHA, account and Node",()=>{
 assert.equal(guard(env,head,"22.15.0").worker,"lcm-eceme-dev");
 for(const x of [{...env,WORKERS_CI:"0"},{...env,WORKERS_CI_BRANCH:"main"},{...env,LCM_DEV_CLOUDFLARE_BUILD:""},{...env,WORKERS_CI_COMMIT_SHA:"b".repeat(40)},{...env,CLOUDFLARE_ACCOUNT_ID:"other"},{...env,LCM_DEV_PUBLISHABLE_KEY:"sb_secret_no"},{...env,LCM_DEV_PUBLISHABLE_KEY:"sb_publishable_SYNTHETIC_TEST_ONLY"}])assert.throws(()=>guard(x,head,"22.15.0"));
 assert.throws(()=>guard(env,head,"24.1.0"));
});
test("stage process cannot receive Cloudflare/GitHub/production credentials or secret keys",()=>{
 const input={...env,PATH:"/usr/bin",CLOUDFLARE_API_TOKEN:"synthetic",CF_API_TOKEN:"synthetic",GITHUB_TOKEN:"synthetic",LCM_PROD_PUBLISHABLE_KEY:"synthetic",SUPABASE_SERVICE_ROLE_KEY:"synthetic",OTHER_SECRET:"synthetic"};
 const out=isolatedEnv(input,"/tmp/synthetic-private");
 for(const k of ["CLOUDFLARE_API_TOKEN","CF_API_TOKEN","GITHUB_TOKEN","LCM_PROD_PUBLISHABLE_KEY","SUPABASE_SERVICE_ROLE_KEY","OTHER_SECRET","LCM_DEV_PUBLISHABLE_KEY"])assert(!Object.hasOwn(out,k));
 assert.equal(isolatedEnv(input,"/tmp/synthetic-private",true).LCM_DEV_PUBLISHABLE_KEY,input.LCM_DEV_PUBLISHABLE_KEY);
});
test("deployment command only uploads versions of exact DEV worker and preserves current variables",()=>{
 const args=uploadArgs();
 assert.deepEqual(args.slice(5,7),["versions","upload"]);assert(!args.includes("deploy"));assert(!args.includes("lcm-eceme-prod"));assert(args.includes("wrangler.dev.json")&&args.includes("lcm-eceme-dev")&&args.includes("--keep-vars")&&args.includes("--strict"));
});
