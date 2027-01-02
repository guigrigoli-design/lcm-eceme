"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const launcher=require("../scripts/cloudflare-protected-dev.cjs");
const {guard,isolatedEnv,runnerEnv,runnerCommand,cachePath,branch,account}=launcher;
const head="a".repeat(40),env={WORKERS_CI:"1",WORKERS_CI_BRANCH:branch,LCM_DEV_CLOUDFLARE_BUILD:"explicit-private-dev-only",WORKERS_CI_COMMIT_SHA:head,LCM_DEV_PUBLISHABLE_KEY:"sb_publishable_"+"x".repeat(24),CLOUDFLARE_ACCOUNT_ID:account};
test("Cloudflare no-upload preparation only accepts protected DEV build with matching branch, SHA, account, Node and historical argument",()=>{
 assert.deepEqual(guard(env,head,"22.15.0",["--upload"]),{worker:"lcm-eceme-dev",upload:false,promotion:false});
 for(const changes of [{WORKERS_CI:"0"},{WORKERS_CI_BRANCH:"main"},{LCM_DEV_CLOUDFLARE_BUILD:""},{WORKERS_CI_COMMIT_SHA:"b".repeat(40)},{CLOUDFLARE_ACCOUNT_ID:"other"},{LCM_DEV_PUBLISHABLE_KEY:"sb_secret_no"},{LCM_DEV_PUBLISHABLE_KEY:"sb_publishable_SYNTHETIC_TEST_ONLY"},{LCM_DEV_CANONICAL_GITHUB_READ_TOKEN:"synthetic"},{LCM_DEV_PUBLICATION_UPLOAD_HMAC:"synthetic"}])assert.throws(()=>guard({...env,...changes},head,"22.15.0",["--upload"]));
 assert.throws(()=>guard(env,head,"24.1.0",["--upload"]));assert.throws(()=>guard(env,head,"22.15.0",["--deploy"]));
});
test("only the DEV client key and canonical npm cache path enter pinned child, never Cloudflare, GitHub or service credentials",()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-launcher-test-"));try{
 const input={...env,PATH:"/usr/bin",NPM_CONFIG_CACHE:tmp,CLOUDFLARE_API_TOKEN:"synthetic",CF_API_TOKEN:"synthetic",GITHUB_TOKEN:"synthetic",LCM_PROD_PUBLISHABLE_KEY:"synthetic",SUPABASE_SERVICE_ROLE_KEY:"synthetic",OTHER_SECRET:"synthetic",NPM_TOKEN:"synthetic",NPM_CONFIG_USERCONFIG:"/hidden"};
 const safe=isolatedEnv(input,"/tmp/synthetic-private"),out=runnerEnv(input,safe,head,"/tmp/verified-checkout");
 for(const k of ["CLOUDFLARE_API_TOKEN","CF_API_TOKEN","GITHUB_TOKEN","LCM_PROD_PUBLISHABLE_KEY","SUPABASE_SERVICE_ROLE_KEY","OTHER_SECRET","NPM_TOKEN","NPM_CONFIG_USERCONFIG"])assert(!Object.hasOwn(out,k));
 assert(!Object.hasOwn(safe,"LCM_DEV_PUBLISHABLE_KEY"));assert.equal(out.LCM_DEV_PUBLISHABLE_KEY,env.LCM_DEV_PUBLISHABLE_KEY);
 assert.equal(out.LCM_18V_NPM_CACHE,fs.realpathSync(tmp));assert.equal(out.LCM_18V_INSTALLED_ROOT,"/tmp/verified-checkout");assert.equal(cachePath({NPM_CONFIG_CACHE:"relative"}),null);assert.equal(cachePath({NPM_CONFIG_CACHE:"/"}),null);
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});
test("no uploader exported; launcher can invoke only pinned Node preflight, not Wrangler or deployment command",()=>{
 assert.equal(launcher.uploadArgs,undefined);
 assert.deepEqual(runnerCommand("/tmp/pinned"),[process.execPath,["/tmp/pinned/03g18v/private-preflight.cjs"]]);
});
