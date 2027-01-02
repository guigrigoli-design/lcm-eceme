"use strict";
// This wrapper intentionally replaces the old uploader: the dashboard still
// invokes --upload, but this revision has NO upload capability, only preflight.
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),{spawnSync}=require("node:child_process");
const PIN="579760a83f856e6eb0976ce3e07a05056a3e3408",BRANCH="integration/03g9a-dev-functional",ACCOUNT="58147ee8ef7ecc06c7518d1698707f7d",REPO="https://github.com/guigrigoli-design/lcm-eceme.git";
function main(env){
 assert.equal(process.argv.length,3,"ARGUMENT_REQUIRED");assert.equal(process.argv[2],"--upload","EXISTING_BUILD_COMMAND_REQUIRED");
 assert.equal(env.WORKERS_CI,"1","PRIVATE_CLOUDFLARE_BUILD_REQUIRED");assert.equal(env.WORKERS_CI_BRANCH,BRANCH,"DEV_BRANCH_REQUIRED");assert.equal(env.LCM_DEV_CLOUDFLARE_BUILD,"explicit-private-dev-only","DEV_APPROVAL_REQUIRED");
 if(env.CLOUDFLARE_ACCOUNT_ID)assert.equal(env.CLOUDFLARE_ACCOUNT_ID,ACCOUNT,"ACCOUNT_MISMATCH");
 assert(typeof env.LCM_DEV_PUBLISHABLE_KEY==="string"&&/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(env.LCM_DEV_PUBLISHABLE_KEY)&&!/SYNTHETIC|PLACEHOLDER|REHEARSAL|TEST/i.test(env.LCM_DEV_PUBLISHABLE_KEY),"DEV_KEY_REQUIRED");
 assert(!Object.hasOwn(env,"LCM_DEV_CANONICAL_GITHUB_READ_TOKEN"),"CANONICAL_TOKEN_MUST_REMAIN_WORKER_ONLY");assert(!Object.hasOwn(env,"LCM_DEV_PUBLICATION_UPLOAD_HMAC"),"UNEXPECTED_UPLOAD_SECRET");
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-18v-private-launcher-"));fs.chmodSync(tmp,0o700);
 const safe={PATH:env.PATH,HOME:path.join(tmp,"home"),TMPDIR:tmp,CI:"true",GIT_TERMINAL_PROMPT:"0",GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",GIT_NO_REPLACE_OBJECTS:"1",GIT_NO_LAZY_FETCH:"1",GIT_ASKPASS:"/bin/false",WRANGLER_SEND_METRICS:"false"};fs.mkdirSync(safe.HOME,{mode:0o700});
 function call(cmd,args,cwd,e,label){const r=spawnSync(cmd,args,{cwd,env:e,encoding:"utf8",maxBuffer:8*1024*1024,stdio:["ignore","pipe","pipe"]});if(r.status!==0){for(const line of (r.stderr||"").split("\n"))if(/^LCM_18V_STAGE_FAILURE [A-Z0-9_]+ [A-Z0-9_]+$|^LCM_18V_STOPPED [A-Z0-9_]+$|^LCM_18U_PREPARATION_STOPPED [A-Z0-9_]+$/.test(line))console.error(line);throw Error(label);}return r.stdout||"";}
 const git=(cwd,...args)=>call("git",args,cwd,safe,"GIT_PIN_FAILED").trim();
 try{
  const head=git(__dirname,"rev-parse","HEAD");assert.equal(head,env.WORKERS_CI_COMMIT_SHA,"BUILD_COMMIT_MISMATCH");assert.match(PIN,/^[a-f0-9]{40}$/);
  const d=path.join(tmp,"source");fs.mkdirSync(d,{mode:0o700});git(d,"init","--quiet");git(d,"fetch","--depth=1","--no-tags",REPO,PIN);git(d,"checkout","--detach","--quiet",PIN);assert.equal(git(d,"rev-parse","HEAD"),PIN,"CANDIDATE_PIN_MISMATCH");
  // No Cloudflare API token, GitHub token, runtime secret or credential is inherited.
  // The only passed key is the existing DEV publishable client key, to the pinned preparation runner.
  const runEnv={...safe,WORKERS_CI:"1",WORKERS_CI_BRANCH:BRANCH,WORKERS_CI_COMMIT_SHA:head,LCM_DEV_CLOUDFLARE_BUILD:"explicit-private-dev-only",LCM_DEV_PUBLISHABLE_KEY:env.LCM_DEV_PUBLISHABLE_KEY};
  const out=call(process.execPath,[path.join(d,"03g18v/private-preflight.cjs")],d,runEnv,"PRIVATE_PREFLIGHT_FAILED");
  const lines=out.split("\n").filter(x=>x.startsWith("LCM_18V_NO_UPLOAD "));assert.equal(lines.length,1,"PREFLIGHT_MARKER_REQUIRED");
  const r=JSON.parse(lines[0].slice("LCM_18V_NO_UPLOAD ".length));assert.equal(r.sourceCommit,PIN);assert.equal(r.mode,"private-operational");assert.equal(r.noUpload,true);assert.equal(r.noPromotion,true);assert.equal(r.devKeyVerifiedByAuthSettings,true);assert.equal(r.preparation.configTarget,"lcm-eceme-dev");assert.equal(r.wranglerDryRun,true);
  console.log("LCM_18V_PRIVATE_OPERATIONAL_PREPARED_NO_UPLOAD "+JSON.stringify({head,candidate:PIN,assets:r.preparation.assetFiles,serverUnchanged:r.preparation.serverUnchanged,devKeyVerified:true,wranglerDryRun:true,upload:false,promotion:false}));
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
try{main(process.env);}catch(e){console.error("LCM_18V_LAUNCHER_STOPPED",/^[A-Z][A-Z0-9_]*$/.test(e.message)?e.message:e.code??e.name);process.exitCode=1;}
