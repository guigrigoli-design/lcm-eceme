"use strict";
// Build-only adapter for a functional DEV candidate, never invokes Wrangler or deploys.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),{spawnSync}=require("node:child_process"),{createHash}=require("node:crypto");
const root=path.resolve(__dirname,".."),plan=require("../docs/03g9a-operational-dev.json");
const sha=b=>createHash("sha256").update(b).digest("hex");
function config({mode,key}){
 assert.ok(["build","ci-check"].includes(mode),"INVALID_MODE");
 assert.ok(typeof key==="string"&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(key),"DEV_PUBLISHABLE_KEY_REQUIRED");
 const synthetic=key==="sb_publishable_SYNTHETIC_CI_ONLY";
 assert.equal(synthetic,mode==="ci-check","SYNTHETIC_KEY_FORBIDDEN");
 return {LCM_PREVIEW_MODE:"development",LCM_PREVIEW_URL:"https://"+plan.target.supabaseProject+".supabase.co",LCM_PREVIEW_PUBLIC_KEY:key,LCM_PREVIEW_PRESENTATION:"institutional",LCM_PREVIEW_INVITES:"false",LCM_PREVIEW_PROFILES_READONLY:"true"};
}
function publicDigest(dir){
 const paths=require("./public-assets.json");assert.equal(paths.length,79);assert.equal(new Set(paths).size,79);
 return sha(JSON.stringify([...paths].sort().map(p=>{const f=path.join(dir,p),b=fs.readFileSync(f);return [p,b.length,sha(b)];})));
}
function run({mode,key}){
 const cfg=config({mode,key}),env={...process.env,...cfg};
 // No Cloudflare token is necessary or permitted in this build.
 for(const k of Object.keys(env))if(/^(?:CLOUDFLARE_|CF_API_|LCM_PROD_)/i.test(k))delete env[k];
 const runScript=(f)=>{const s=spawnSync(process.execPath,[path.join(root,f)],{cwd:root,env,stdio:"inherit"});assert.equal(s.status,0,"DEV_BUILD_FAILED");};
 const out=path.join(root,"dist-auth-preview");
 try{
  runScript("scripts/build-auth-preview.cjs");
  runScript("scripts/test-auth-preview-dist.cjs");
  const digest=publicDigest(path.join(root,"dist"));assert.equal(digest,plan.source.expectedPublicDigest,"PUBLIC_DIGEST_MISMATCH");
  const generated=fs.readFileSync(path.join(out,"js/auth-dev-config.js"),"utf8");
  assert.ok(generated.includes('"invitesEnabled":false')&&generated.includes('"profileWritesEnabled":false')&&generated.includes('"environment":"development"'),"DEV_GUARDS");
  assert.ok(!fs.existsSync(path.join(root,"dist","auth-dev.html")),"PUBLIC_BUILD_EXCLUSION");
  return {stage:plan.stage,mode,publicAssets:79,publicDigest:digest,authProfile:"DEV-only",invitesEnabled:false,profileWritesEnabled:false,editorialWritesEnabled:false,deployableExistingWorker:false,workerUpload:false,hostedAuthVerified:false};
 }finally{if(mode==="ci-check")fs.rmSync(out,{recursive:true,force:true});}
}
module.exports={config,publicDigest,run};
if(require.main===module){
 const mode=process.argv.length===3&&process.argv[2]==="--ci-check"?"ci-check":"build";
 assert.ok(mode==="ci-check"||process.argv.length===2&&process.env.LCM_DEV_FUNCTIONAL_BUILD==="explicit-dev-only","EXPLICIT_DEV_BUILD_REQUIRED");
 const key=mode==="ci-check"?"sb_publishable_SYNTHETIC_CI_ONLY":process.env.LCM_DEV_PUBLISHABLE_KEY;
 console.log("LCM_DEV_FUNCTIONAL_CANDIDATE "+JSON.stringify(run({mode,key})));
}
