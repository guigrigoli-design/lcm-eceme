"use strict";
// Cloudflare's private Workers Builds runner only. Snapshot lives in ephemeral private storage;
// no GitHub artifacts/commits, no root Wrangler config, no traffic promotion.
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),{spawnSync}=require("node:child_process");
const plan=require("../docs/03g9a-operational-dev.json"),root=path.resolve(__dirname,"..");
const account="58147ee8ef7ecc06c7518d1698707f7d",branch="integration/03g9a-dev-functional";
const site="https://github.com/guigrigoli-design/lcm-eceme.git",sandbox="https://github.com/guigrigoli-design/lcm-content-sandbox.git";
const stageSource="57a997f165762295dbe2ca97a23afa4d3e3d5c4b",runtimeSource="52ec60d855f08564db9512d34c5edcb61cff3d1c";
const currentDigest="431f3a5f9ce5f716cd8a83d1d4db19557ee4010043f5ce36970b3e12a164e943";
const wrangler="wrangler@4.171.1";
const requiredSecrets=["LCM_ACCESS_ALLOWED_EMAIL","LCM_ACCESS_AUDIENCE","LCM_ACCESS_TEAM_ORIGIN","LCM_DEV_PUBLISHABLE_KEY","LCM_DEV_SNAPSHOT_DIGEST","LCM_DEV_DRAFT_HMAC_SECRET"];
function guard(env,head,nodeVersion){
 assert.equal(env.WORKERS_CI,"1","CLOUDFLARE_PRIVATE_BUILD_REQUIRED");
 assert.equal(env.WORKERS_CI_BRANCH,branch,"DEV_BRANCH_REQUIRED");
 assert.equal(env.LCM_DEV_CLOUDFLARE_BUILD,"explicit-private-dev-only","DEV_BUILD_APPROVAL_REQUIRED");
 assert.match(head,/^[a-f0-9]{40}$/,"INVALID_HEAD");assert.equal(env.WORKERS_CI_COMMIT_SHA,head,"BUILD_COMMIT_MISMATCH");
 assert.equal(nodeVersion.split(".")[0],"22","NODE_22_REQUIRED");
 if(env.CLOUDFLARE_ACCOUNT_ID)assert.equal(env.CLOUDFLARE_ACCOUNT_ID,account,"ACCOUNT_MISMATCH");
 const key=env.LCM_DEV_PUBLISHABLE_KEY;assert(typeof key==="string"&&/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key)&&!key.includes("SYNTHETIC"),"DEV_PUBLISHABLE_KEY_REQUIRED");
 return {worker:plan.target.worker,branch,head};
}
function isolatedEnv(env,tmp,includeKey=false){
 const out={};for(const k of ["PATH","HOME","LANG","LC_ALL","TZ","USER","LOGNAME","SHELL","TERM","npm_config_cache","NPM_CONFIG_CACHE"])if(env[k])out[k]=env[k];
 Object.assign(out,{TMPDIR:tmp,CI:"true",GIT_TERMINAL_PROMPT:"0",GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",GIT_NO_REPLACE_OBJECTS:"1",GIT_NO_LAZY_FETCH:"1",GIT_ASKPASS:"/bin/false"});
 if(includeKey)out.LCM_DEV_PUBLISHABLE_KEY=env.LCM_DEV_PUBLISHABLE_KEY;
 return out;
}
function call(cmd,args,{cwd,env,label,capture=true}){
 const s=spawnSync(cmd,args,{cwd,env,encoding:"utf8",maxBuffer:16*1024*1024,stdio:capture?["ignore","pipe","pipe"]:"inherit"});
 assert.equal(s.status,0,label);return s.stdout||"";
}
function readPrivateDir(work,result,field){
 const d=result[field];assert(typeof d==="string","PRIVATE_RESULT_MISSING");const real=fs.realpathSync(d);assert(real.startsWith(work+path.sep)&&fs.statSync(real).isDirectory(),"PRIVATE_RESULT_OUTSIDE_BUILD");return real;
}
function clonePinned({work,env,remote,dirName,revisions,checkout,main=false}){
 const dir=path.join(work,dirName);fs.mkdirSync(dir,{mode:0o700});
 const git=(...a)=>call("git",a,{cwd:dir,env,label:"PINNED_GIT_FAILED"}).trim();
 git("init","--quiet");git("remote","add","origin",remote);
 if(main){git("fetch","--no-tags","--depth=1","origin","refs/heads/main:refs/heads/main");assert.equal(git("rev-parse","refs/heads/main"),checkout,"CANONICAL_MAIN_MOVED");}
 else for(const rev of revisions)git("fetch","--no-tags","--depth=1","origin",rev);
 git("checkout","--detach","--quiet",checkout);assert.equal(git("rev-parse","HEAD"),checkout,"CHECKOUT_MISMATCH");return dir;
}
function uploadArgs(){return ["--offline","--yes","--package="+wrangler,"--","wrangler","versions","upload","--config","wrangler.dev.json","--name",plan.target.worker,"--keep-vars","--strict","--message","LCM DEV persistent drafts candidate (no promotion)"];}
function prepareAndUpload(env){
 const head=call("git",["rev-parse","HEAD"],{cwd:root,env:isolatedEnv(env,os.tmpdir()),label:"GIT_HEAD_FAILED"}).trim();
 guard(env,head,process.versions.node);
 const work=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-cf-private-"));fs.chmodSync(work,0o700);
 const safe=isolatedEnv(env,work),buildEnv=isolatedEnv(env,work,true);
 try{
  // No deploy token is passed to dependency installation, cloning or snapshot assembly.
  call("npm",["ci","--ignore-scripts","--no-audit","--no-fund"],{cwd:root,env:safe,label:"DEPENDENCIES_FAILED"});
  call("npm",["exec","--yes","--package="+wrangler,"--","wrangler","--version"],{cwd:root,env:safe,label:"WRANGLER_INSTALL_FAILED"});
  call("git",["fetch","--no-tags","--depth=1",site,plan.source.base],{cwd:root,env:safe,label:"BASE_GIT_OBJECT_MISSING"});
  const institutional=clonePinned({work,env:safe,remote:site,dirName:"institutional",revisions:[plan.source.base],checkout:plan.source.base,main:true});
  const src=clonePinned({work,env:safe,remote:sandbox,dirName:"sandbox",revisions:[stageSource,runtimeSource],checkout:stageSource});
  const run=(p,args,label)=>JSON.parse(call(process.execPath,[path.join(src,p),...args],{cwd:src,env:safe,label}));
  const migration=readPrivateDir(work,run("tools/migration/prepare-migration-package.cjs",[institutional],"MIGRATION_PREPARE_FAILED"),"outputDirectory");
  const stage=readPrivateDir(work,run("tools/migration/stage-dev-release.cjs",[institutional,migration],"PRIVATE_STAGE_FAILED"),"privateDirectory");
  // Use exact live RC4 baseline; refuse an unexpected reconstruction.
  const staged=JSON.parse(fs.readFileSync(path.join(stage,"dev-build-input.json"),"utf8"));assert.equal(staged.snapshotDigest,currentDigest,"RC4_SNAPSHOT_MISMATCH");
  const raw=call(process.execPath,["-e",'const m=require("./scripts/compose-protected-dev.cjs");console.log("LCM_RESULT "+JSON.stringify(m.compose({privateStage:process.argv[1],key:process.env.LCM_DEV_PUBLISHABLE_KEY})));',stage],{cwd:root,env:buildEnv,label:"PROTECTED_COMPOSE_FAILED"});
  const matches=raw.split("\n").filter(s=>s.startsWith("LCM_RESULT "));assert.equal(matches.length,1,"COMPOSE_RESULT_MISSING");
  const result=JSON.parse(matches[0].slice(11)),dest=readPrivateDir(work,result,"privateDirectory");
  assert.equal(result.worker,plan.target.worker);assert.equal(result.snapshotDigest,currentDigest);assert.equal(result.publicDigest,plan.source.expectedPublicDigest);assert.equal(result.hostedAuthVerified,false);
  const draftIntegration=require("../03g9c/dev-drafts/integrate.cjs").integrate(dest);\n  assert.equal(draftIntegration.assetIncrement,2);assert.equal(draftIntegration.draftOnly,true);assert.equal(draftIntegration.editorialWritesEnabled,false);\n  const cpath=path.join(dest,"wrangler.dev.json"),config=JSON.parse(fs.readFileSync(cpath,"utf8"));
  require("./compose-protected-dev.cjs").verifyConfig(JSON.stringify(config));
  // Only a declaration of required pre-existing secrets, never new secret values.
  config.secrets={required:requiredSecrets};config.keep_vars=true;fs.writeFileSync(cpath,JSON.stringify(config,null,2)+"\n",{mode:0o600});
  // Build bundle with no credentials first; no traffic/route mutation.
  call("npm",["exec","--offline","--yes","--package="+wrangler,"--","wrangler","deploy","--dry-run","--config","wrangler.dev.json","--name",plan.target.worker],{cwd:dest,env:safe,label:"PRIVATE_WRANGLER_DRY_RUN_FAILED"});
  console.log("LCM private DEV build verified: "+(result.assets+draftIntegration.assetIncrement)+" assets, exact RC4 snapshot, "+result.publicDigest+"; draft persistence only");
  // Only the final official versions upload receives the build runner's existing token. Do not use deploy.
  const uploadEnv={...safe,CLOUDFLARE_ACCOUNT_ID:account};
  for(const k of ["CLOUDFLARE_API_TOKEN","CF_API_TOKEN","WORKERS_CI","WORKERS_CI_BUILD_UUID","WORKERS_CI_COMMIT_SHA","WORKERS_CI_BRANCH"])if(env[k])uploadEnv[k]=env[k];
  const output=call("npm",["exec",...uploadArgs()],{cwd:dest,env:uploadEnv,label:"DEV_VERSION_UPLOAD_FAILED"});
  // Print only the published version identifier diagnostic; never echo paths, full command output or credentials.
  const ids=[...output.matchAll(/(?:Version ID|Version ID:|Current Version ID)\s*:?\s*([a-f0-9-]{36})/gi)].map(x=>x[1]);
  if(ids.length)console.log("LCM DEV uploaded version "+ids.at(-1));
  else console.log("LCM DEV versions upload returned success; verify ID in dashboard.");
 }finally{fs.rmSync(work,{recursive:true,force:true});fs.rmSync(path.join(root,"dist-auth-preview"),{recursive:true,force:true});}
}
module.exports={guard,isolatedEnv,uploadArgs,branch,account};
if(require.main===module){try{assert(process.argv.length===3&&process.argv[2]==="--upload","EXPLICIT_UPLOAD_COMMAND_REQUIRED");prepareAndUpload(process.env);}catch(e){console.error("LCM_PROTECTED_BUILD_STOPPED:",/^[A-Z][A-Z0-9_]*$/.test(e.message)?e.message:e.code??e.name);process.exitCode=1;}}

