"use strict";
// Cloudflare private DEV build runner only. No deployment, no routes, no preview enablement.
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),{spawnSync}=require("node:child_process");
const {compose}=require("./compose-publication-dev.cjs"),{ENABLE, runtimeFactory}=require("./publication-runtime.cjs");
const ACCOUNT="58147ee8ef7ecc06c7518d1698707f7d",WORKER="lcm-eceme-dev",BRANCH="integration/03g9a-dev-functional",WRANGLER="wrangler@4.171.1";
const BASE="1d04d278528f770bf098d28b4e778600e14f3c6b",OP="49557aac3534b23d14f2f552bec2f67c8ac8eaf2",REF="792fe1c1e430b355a6667c0c3324b8bb05e9c3c8",SOURCE="52ec60d855f08564db9512d34c5edcb61cff3d1c",STAGE="57a997f165762295dbe2ca97a23afa4d3e3d5c4b";
const REPO="https://github.com/guigrigoli-design/lcm-eceme.git",SANDBOX="https://github.com/guigrigoli-design/lcm-content-sandbox.git";
const REQUIRED=["LCM_ACCESS_ALLOWED_EMAIL","LCM_ACCESS_AUDIENCE","LCM_ACCESS_TEAM_ORIGIN","LCM_DEV_PUBLISHABLE_KEY","LCM_DEV_SNAPSHOT_DIGEST","LCM_DEV_DRAFT_HMAC_SECRET","LCM_DEV_PUBLICATION_HMAC_SECRET"];
function guard(env,head,version){
 assert.equal(env.WORKERS_CI,"1","CLOUDFLARE_PRIVATE_BUILD_REQUIRED");assert.equal(env.WORKERS_CI_BRANCH,BRANCH,"DEV_BRANCH_REQUIRED");
 assert.equal(env.LCM_DEV_CLOUDFLARE_BUILD,"explicit-private-dev-only","DEV_BUILD_APPROVAL_REQUIRED");
 assert.match(head,/^[a-f0-9]{40}$/);assert.equal(env.WORKERS_CI_COMMIT_SHA,head,"BUILD_COMMIT_MISMATCH");assert.equal(version.split(".")[0],"22","NODE_22_REQUIRED");
 if(env.CLOUDFLARE_ACCOUNT_ID)assert.equal(env.CLOUDFLARE_ACCOUNT_ID,ACCOUNT,"ACCOUNT_MISMATCH");
 assert(typeof env.LCM_DEV_PUBLISHABLE_KEY==="string"&&/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(env.LCM_DEV_PUBLISHABLE_KEY)&&!/SYNTHETIC|PLACEHOLDER/i.test(env.LCM_DEV_PUBLISHABLE_KEY),"DEV_PUBLISHABLE_KEY_REQUIRED");
 assert(typeof env.LCM_DEV_PUBLICATION_UPLOAD_HMAC==="string"&&/^[a-f0-9]{64}$/.test(env.LCM_DEV_PUBLICATION_UPLOAD_HMAC),"DEV_PUBLICATION_HMAC_REQUIRED");
 return true;
}
function safeEnv(env,tmp){const out={};for(const k of ["PATH","HOME","LANG","LC_ALL","TZ","USER","LOGNAME","SHELL","TERM","npm_config_cache","NPM_CONFIG_CACHE"])if(env[k])out[k]=env[k];return {...out,TMPDIR:tmp,CI:"true",GIT_TERMINAL_PROMPT:"0",GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",GIT_NO_REPLACE_OBJECTS:"1",GIT_NO_LAZY_FETCH:"1",GIT_ASKPASS:"/bin/false"};}
function call(cmd,args,{cwd,env,label}){const r=spawnSync(cmd,args,{cwd,env,encoding:"utf8",maxBuffer:16*1024*1024,stdio:["ignore","pipe","pipe"]});assert.equal(r.status,0,label);return r.stdout||"";}
function clone(work,safe,name,remote,commits,rev,main=false){const d=path.join(work,name);fs.mkdirSync(d,{mode:0o700});const git=(...args)=>call("git",args,{cwd:d,env:safe,label:"PINNED_GIT_FAILED"}).trim();git("init","--quiet");git("remote","add","origin",remote);for(const x of commits)git("fetch","--depth=1","--no-tags","origin",x);git("checkout","--detach","--quiet",rev);assert.equal(git("rev-parse","HEAD"),rev);if(main)git("branch","main",rev);return d;}
function within(work,d){assert(typeof d==="string");const x=fs.realpathSync(d);assert(x.startsWith(work+path.sep)&&fs.statSync(x).isDirectory(),"PRIVATE_RESULT_OUTSIDE_BUILD");return x;}
function validateConfig(c){assert.equal(c.name,WORKER);assert.equal(c.main,"worker-dev.mjs");assert.equal(c.assets.directory,"./dist-auth-preview");assert.equal(c.assets.binding,"ASSETS");assert.deepEqual(c.assets.run_worker_first,["/api","/api/*"]);assert.equal(c.workers_dev,true);assert.equal(c.preview_urls,false);assert(!c.route&&!c.routes&&!c.account_id&&!c.env);assert.equal(c.vars.LCM_DEV_PUBLICATION_MODE,ENABLE);assert.equal(c.keep_vars,true);assert.deepEqual(c.secrets.required,REQUIRED);}
function uploadArgs(secretFile){assert(path.isAbsolute(secretFile));return ["--offline","--yes","--package="+WRANGLER,"--","wrangler","versions","upload","--config","wrangler.publication-dev.json","--name",WORKER,"--keep-vars","--strict","--secrets-file",secretFile,"--message","LCM 03G.17O DEV review-only candidate (no promotion)"];}
function run(env,head){
 guard(env,head,process.versions.node);
 const work=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-dev-publication-upload-"));fs.chmodSync(work,0o700);
 const safe=safeEnv(env,work);
 try{
  // No secret or Cloudflare token passed to dependencies, Git, or stage creation.
  const base=clone(work,safe,"base",REPO,[BASE],BASE,true),op=clone(work,safe,"operational",REPO,[BASE,OP],OP),ref=clone(work,safe,"reference",REPO,[REF],REF);
  const stageRepo=clone(work,safe,"sandbox",SANDBOX,[SOURCE,STAGE],STAGE);
  call("npm",["ci","--ignore-scripts","--no-audit","--no-fund"],{cwd:op,env:safe,label:"DEPENDENCIES_FAILED"});
  call("npm",["exec","--yes","--package="+WRANGLER,"--","wrangler","--version"],{cwd:op,env:safe,label:"WRANGLER_INSTALL_FAILED"});
  const helper=(p,args,label)=>JSON.parse(call(process.execPath,[path.join(stageRepo,p),...args],{cwd:stageRepo,env:safe,label}));
  const migration=within(work,helper("tools/migration/prepare-migration-package.cjs",[base],"MIGRATION_FAILED").outputDirectory);
  const stage=within(work,helper("tools/migration/stage-dev-release.cjs",[base,migration],"STAGE_FAILED").privateDirectory);
  // Composer child gets only the public client key, not the secret or upload token.
  const command='const m=require(process.argv[1]);console.log("LCM_RESULT "+JSON.stringify(m.compose({operational:process.argv[2],reference:process.argv[3],stage:process.argv[4],key:process.env.LCM_DEV_PUBLISHABLE_KEY,real:true})));';
  const output=call(process.execPath,["-e",command,path.join(__dirname,"compose-publication-dev.cjs"),op,ref,stage],{cwd:op,env:{...safe,LCM_DEV_PUBLISHABLE_KEY:env.LCM_DEV_PUBLISHABLE_KEY},label:"PRIVATE_COMPOSITION_FAILED"});
  const line=output.split("\n").filter(x=>x.startsWith("LCM_RESULT "));assert.equal(line.length,1);
  const receipt=JSON.parse(line[0].slice(11)),dest=within(work,receipt.privateDirectory);
  assert.equal(receipt.worker,WORKER);assert.equal(receipt.snapshotDigest,"431f3a5f9ce5f716cd8a83d1d4db19557ee4010043f5ce36970b3e12a164e943");assert.equal(receipt.syntheticKey,false);assert.equal(receipt.publicationEnabled,false);assert.equal(receipt.reviewEnabledIfPromoted,true);
  validateConfig(JSON.parse(fs.readFileSync(path.join(dest,"wrangler.publication-dev.json"),"utf8")));
  const authConfig=fs.readFileSync(path.join(dest,"dist-auth-preview/js/auth-dev-config.js"),"utf8");assert(authConfig.includes(env.LCM_DEV_PUBLISHABLE_KEY)&&authConfig.includes("myfgimscxvczmkhxunij")&&!authConfig.includes("fskzxgkvblyltxkkjmqs"),"DEV_AUTH_CONFIG_MISMATCH");
  const dry=call("npm",["exec","--offline","--yes","--package="+WRANGLER,"--","wrangler","deploy","--dry-run","--config","wrangler.publication-dev.json","--name",WORKER],{cwd:dest,env:safe,label:"WRANGLER_DRY_RUN_FAILED"});
  assert(dry.includes("--dry-run: exiting now.")||dry.includes("Total Upload"),"DRY_RUN_UNCONFIRMED");
  const file=path.join(work,"upload-secret.json");fs.writeFileSync(file,JSON.stringify({LCM_DEV_PUBLICATION_HMAC_SECRET:env.LCM_DEV_PUBLICATION_UPLOAD_HMAC}),{flag:"wx",mode:0o600});
  const uploadEnv={...safe,CLOUDFLARE_ACCOUNT_ID:ACCOUNT};
  for(const k of ["CLOUDFLARE_API_TOKEN","CF_API_TOKEN","WORKERS_CI","WORKERS_CI_BUILD_UUID","WORKERS_CI_COMMIT_SHA","WORKERS_CI_BRANCH"])if(env[k])uploadEnv[k]=env[k];
  // Single official version upload. No deploy, no settings/route operations.
  const uploaded=call("npm",["exec",...uploadArgs(file)],{cwd:dest,env:uploadEnv,label:"DEV_VERSION_UPLOAD_FAILED"});
  const ids=[...uploaded.matchAll(/(?:Version ID|Current Version ID)\s*:?\s*([a-f0-9-]{36})/gi)].map(x=>x[1]);assert(ids.length>0,"VERSION_ID_UNCONFIRMED");
  console.log("LCM_DEV_PUBLICATION_VERSION_UPLOADED "+ids.at(-1)+" NO_PROMOTION");
 }finally{fs.rmSync(work,{recursive:true,force:true});}
}
module.exports={guard,safeEnv,validateConfig,uploadArgs,run};
