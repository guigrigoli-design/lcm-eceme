"use strict";
// Only builds and validates a private candidate. No Cloudflare commands or network calls.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),{createHash}=require("node:crypto");
const {KEY}=require("../03g18s/full-bundle.cjs"),{inventory}=require("../03g18t/asset-audit.cjs");
const {assetAudit}=require("../docs/03g18t-dev-operational-audit-receipt.json");
const TARGET="lcm-eceme-dev",LOCAL="lcm-03g18u-local-only",DEV_URL="https://myfgimscxvczmkhxunij.supabase.co";
const BASE_DIGEST="7daba188987e47fff15fd021323d9bfbb655bdf956f7c834e019117da1cbeeb8",SNAP="431f3a5f9ce5f716cd8a83d1d4db19557ee4010043f5ce36970b3e12a164e943";
const REHEARSAL_KEY="sb_publishable_18U_REHEARSAL_ONLY_NOT_A_REAL_KEY";
const AUTH="js/auth-dev-config.js",PREFIX="window.LCM_DEV_AUTH=Object.freeze(",SUFFIX=");\n";
const NAMES=["LCM_ACCESS_ALLOWED_EMAIL","LCM_ACCESS_AUDIENCE","LCM_ACCESS_TEAM_ORIGIN","LCM_DEV_PUBLISHABLE_KEY","LCM_DEV_SNAPSHOT_DIGEST","LCM_DEV_DRAFT_HMAC_SECRET","LCM_DEV_PUBLICATION_HMAC_SECRET","LCM_DEV_CANONICAL_GITHUB_READ_TOKEN"];
const ASSETS={directory:"./dist-auth-preview",binding:"ASSETS",not_found_handling:"none",run_worker_first:["/api","/api/*"]};
const VARS={LCM_DEV_PUBLICATION_MODE:"disabled",LCM_DEV_OBSERVER_MODE:"disabled"};
const sha=b=>createHash("sha256").update(b).digest("hex");
function localBaseline(){return {name:"lcm-03g18s-local-only",main:"worker-dev.mjs",compatibility_date:"2026-12-07",compatibility_flags:["nodejs_compat"],workers_dev:false,preview_urls:false,assets:ASSETS,vars:VARS};}
function targetConfig(prior){
 assert.deepEqual(prior,localBaseline(),"UNEXPECTED_LOCAL_CONFIGURATION");
 return {...prior,name:TARGET,workers_dev:true,preview_urls:false,assets:{...ASSETS},vars:{...VARS},keep_vars:true,secrets:{required:[...NAMES]}};
}
function rehearsalConfig(target){assert.deepEqual(target,targetConfig(localBaseline()));return {...target,name:LOCAL,workers_dev:false};}
function authConfig(text,key,mode){
 assert(text.startsWith(PREFIX)&&text.endsWith(SUFFIX),"AUTH_CONFIG_FORMAT_CHANGED");
 const obj=JSON.parse(text.slice(PREFIX.length,-SUFFIX.length));
 assert.deepEqual(obj,{url:DEV_URL,publishableKey:KEY,environment:"development",presentation:"institutional",invitesEnabled:false,profileWritesEnabled:false},"AUTH_CONFIG_GUARD_MISMATCH");
 assert.equal(text,PREFIX+JSON.stringify(obj)+SUFFIX,"AUTH_CONFIG_ENCODING_CHANGED");
 assert.equal(mode==="rehearsal"?key===REHEARSAL_KEY:mode==="private-operational"&&typeof key==="string"&&/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key)&&!/SYNTHETIC|PLACEHOLDER|REHEARSAL|TEST|NOT_A_REAL_KEY/i.test(key),true,"INVALID_KEY_FOR_MODE");
 return PREFIX+JSON.stringify({...obj,publishableKey:key})+SUFFIX;
}
function compareManifest(inv,manifest,expectedAuthHash){
 const expected=manifest.map(([p,h])=>[p,p===AUTH?expectedAuthHash:h]);
 assert.deepEqual(inv.files.map(([p,h])=>[p,h]),expected,"ASSET_MANIFEST_MISMATCH");
 assert.equal(inv.fileCount,108);assert.equal(inv.directoryCount,5);assert.equal(inv.entryCount,113);
}
function privateGuard(root,env){
 assert.equal(env.WORKERS_CI,"1","CLOUDFLARE_PRIVATE_BUILD_REQUIRED");
 assert.equal(env.WORKERS_CI_BRANCH,"integration/03g9a-dev-functional","DEV_BRANCH_REQUIRED");
 assert.equal(env.LCM_DEV_CLOUDFLARE_BUILD,"explicit-private-dev-only","DEV_APPROVAL_REQUIRED");
 assert.equal(env.LCM_18U_MODE,"explicit-private-prepare-no-upload","PREPARATION_ONLY_REQUIRED");
 assert.match(env.WORKERS_CI_COMMIT_SHA||"",/^[a-f0-9]{40}$/,"BUILD_COMMIT_REQUIRED");
 assert(!Object.hasOwn(env,"LCM_DEV_CANONICAL_GITHUB_READ_TOKEN"),"CANONICAL_READ_TOKEN_MUST_REMAIN_WORKER_ONLY");
 assert(!Object.hasOwn(env,"LCM_DEV_PUBLICATION_UPLOAD_HMAC"),"UNEXPECTED_UPLOAD_SECRET");
 if(env.CLOUDFLARE_ACCOUNT_ID)assert.equal(env.CLOUDFLARE_ACCOUNT_ID,"58147ee8ef7ecc06c7518d1698707f7d","ACCOUNT_MISMATCH");
 const p=fs.realpathSync(root),tmp=fs.realpathSync(require("node:os").tmpdir());
 assert(p.startsWith(tmp+path.sep)&&p!==tmp,"PRIVATE_STAGE_REQUIRED");
}
function prepare(root,{mode,key,env=process.env}){
 if(mode==="private-operational")privateGuard(root,env);else assert.equal(mode,"rehearsal","INVALID_MODE");
 const assets=path.join(root,"dist-auth-preview"),prior=JSON.parse(fs.readFileSync(path.join(root,"wrangler.local-only.json")));
 const target=targetConfig(prior),manifest=assetAudit.comparison.manifest;
 const before=inventory(assets);assert.equal(before.digest,BASE_DIGEST,"ASSET_BASELINE_MISMATCH");
 const authFile=path.join(assets,AUTH),raw=fs.readFileSync(authFile,"utf8");
 compareManifest(before,manifest,sha(raw));
 const next=authConfig(raw,key,mode),snap=JSON.parse(fs.readFileSync(path.join(root,"private-server/snapshot.json")));
 assert.equal(snap.snapshotDigest,SNAP,"SNAPSHOT_MISMATCH");
 const wholeBefore=inventory(root);
 fs.writeFileSync(authFile,next,{mode:0o600});
 const after=inventory(assets);compareManifest(after,manifest,sha(next));
 assert.equal(fs.readFileSync(authFile,"utf8").replace(key,KEY),raw,"CLIENT_CONFIG_DRIFT");
 const wholeAfter=inventory(root);
 assert.deepEqual(wholeAfter.files.map(([p,h])=>[p,h]),wholeBefore.files.map(([p,h])=>[p,p==="dist-auth-preview/"+AUTH?sha(next):h]),"SERVER_OR_AUXILIARY_DRIFT");
 // Rehearsal never writes a configuration capable of referencing operational Worker.
 const output=mode==="rehearsal"?rehearsalConfig(target):target;
 const configName=mode==="rehearsal"?"wrangler.18u-local-only.json":"wrangler.18u-private.json";
 fs.writeFileSync(path.join(root,configName),JSON.stringify(output,null,2)+"\n",{flag:"wx",mode:0o600});
 // No key, auth config hash, credential-dependent output digest, or private paths in report.
 return {mode,assetFiles:after.fileCount,directories:after.directoryCount,normalizedAssetDigest:BASE_DIGEST,serverFiles:wholeBefore.files.filter(([p])=>!p.startsWith("dist-auth-preview/")).length,serverUnchanged:true,changedAssets:[AUTH],snapshotDigest:SNAP,privateCredentialsInReport:false,observerEnabled:false,publicationReviewEnabled:false,invitesEnabled:false,profileWritesEnabled:false,candidateTarget:TARGET,configTarget:output.name,previewUrls:false,requiredRuntimeSecrets:NAMES.length,keepVars:true,upload:false,promotion:false};
}
function uploadArgs(){return ["versions","upload","--config","wrangler.18u-private.json","--name",TARGET,"--keep-vars","--strict","--message","LCM 03G.18U DEV gated candidate (no promotion)"];}
module.exports={prepare,authConfig,targetConfig,localBaseline,rehearsalConfig,privateGuard,uploadArgs,REHEARSAL_KEY,KEY,NAMES};
if(require.main===module){try{
 assert.equal(process.argv.length,3,"ROOT_REQUIRED");
 const mode=process.env.LCM_18U_MODE==="explicit-ci-no-upload"?"rehearsal":"private-operational";
 const key=mode==="rehearsal"?REHEARSAL_KEY:process.env.LCM_DEV_PUBLISHABLE_KEY;
 if(mode==="rehearsal")assert(!Object.keys(process.env).some(k=>/^(CLOUDFLARE_|CF_API_|LCM_PROD_|LCM_DEV_PUBLISHABLE_KEY|LCM_DEV_.*SECRET|LCM_DEV_.*TOKEN)/i.test(k)),"CREDENTIALS_IN_CI");
 console.log("LCM_18U_PREPARATION "+JSON.stringify(prepare(process.argv[2],{mode,key})));
}catch(e){console.error("LCM_18U_PREPARATION_STOPPED",/^[A-Z][A-Z0-9_]*$/.test(e.message)?e.message:e.code??e.name);process.exitCode=1;}}
