"use strict";
// 03G.17O one-purpose launcher for the existing protected DEV build; no PROD, no deploy.
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),{execFileSync}=require("node:child_process");
const PIN="4f5e93e648cf34f3814d86fba306259dbc667211",BRANCH="integration/03g9a-dev-functional";
function main(env){
 assert(process.argv.length===3&&process.argv[2]==="--upload","UPLOAD_COMMAND_REQUIRED");
 assert.equal(env.WORKERS_CI,"1","PRIVATE_CLOUDFLARE_BUILD_REQUIRED");assert.equal(env.WORKERS_CI_BRANCH,BRANCH,"DEV_BRANCH_REQUIRED");
 assert.equal(env.LCM_DEV_CLOUDFLARE_BUILD,"explicit-private-dev-only","DEV_APPROVAL_REQUIRED");
 assert(/^[a-f0-9]{64}$/.test(env.LCM_DEV_PUBLICATION_UPLOAD_HMAC||""),"ONE_TIME_UPLOAD_SECRET_REQUIRED");
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-dev-review-launcher-"));fs.chmodSync(tmp,0o700);
 const safe={PATH:env.PATH,HOME:env.HOME,TMPDIR:tmp,CI:"true",GIT_TERMINAL_PROMPT:"0",GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",GIT_ASKPASS:"/bin/false",GIT_NO_REPLACE_OBJECTS:"1",GIT_NO_LAZY_FETCH:"1"};
 const git=(cwd,...args)=>execFileSync("git",args,{cwd,env:safe,encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();
 try{
  const head=git(__dirname,"rev-parse","HEAD");assert.equal(head,env.WORKERS_CI_COMMIT_SHA,"BUILD_COMMIT_MISMATCH");
  git(tmp,"init","--quiet");git(tmp,"fetch","--depth=1","--no-tags","https://github.com/guigrigoli-design/lcm-eceme.git",PIN);git(tmp,"checkout","--detach","--quiet",PIN);assert.equal(git(tmp,"rev-parse","HEAD"),PIN,"UPLOAD_CANDIDATE_MISMATCH");
  require(path.join(tmp,"03g17/cloudflare-publication-dev.cjs")).run(env,head);
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
try{main(process.env);}catch(e){console.error("LCM_DEV_PUBLICATION_UPLOAD_STOPPED:",/^[A-Z][A-Z0-9_]*$/.test(e.message)?e.message:e.code??e.name);process.exitCode=1;}
