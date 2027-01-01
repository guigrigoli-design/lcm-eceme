"use strict";
// Explicit private build runner for the dedicated administrative Worker.
// GitHub mode requires an environment-restricted Worker-only token and an explicit request.
// Uploads a version only (never deploys, changes traffic/routes, or writes the public Worker).
const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),assert=require("node:assert/strict"),{spawnSync}=require("node:child_process"),{TARGET}=require("./derive-prod.cjs");
const remoteGuard=require("./remote-guard.cjs");
const root=path.resolve(__dirname,".."),branch="dev/03g10-prod-candidate",account="58147ee8ef7ecc06c7518d1698707f7d";
const site="https://github.com/guigrigoli-design/lcm-eceme.git",sandbox="https://github.com/guigrigoli-design/lcm-content-sandbox.git",base="1d04d278528f770bf098d28b4e778600e14f3c6b",operational="49557aac3534b23d14f2f552bec2f67c8ac8eaf2",reference="792fe1c1e430b355a6667c0c3324b8bb05e9c3c8",stageRev="57a997f165762295dbe2ca97a23afa4d3e3d5c4b",sourceRev="52ec60d855f08564db9512d34c5edcb61cff3d1c",wrangler="wrangler@4.171.1";
function guard(env,head,nodeVersion){
 assert.equal(env.LCM_PROD_ADMIN_CLOUDFLARE,"explicit-dedicated-prod-admin-only","APPROVAL_REQUIRED");assert.match(head,/^[a-f0-9]{40}$/);assert.equal(nodeVersion.split(".")[0],"22");
 if(env.GITHUB_ACTIONS==="true"){
  assert.equal(env.LCM_PROD_ADMIN_GITHUB_CI,"explicit-worker-scoped-upload-only","GITHUB_UPLOAD_APPROVAL_REQUIRED");
  assert.equal(env.GITHUB_REPOSITORY,"guigrigoli-design/lcm-eceme","REPOSITORY_REQUIRED");assert.equal(env.GITHUB_REPOSITORY_ID,"1137151282","REPOSITORY_ID_REQUIRED");
  assert.equal(env.GITHUB_REF,"refs/heads/"+branch,"ADMIN_BRANCH_REQUIRED");assert.equal(env.GITHUB_SHA,head,"BUILD_COMMIT_MISMATCH");
  assert.equal(env.GITHUB_EVENT_NAME,"push","PUSH_REQUEST_REQUIRED");assert.notEqual(env.WORKERS_CI,"1","AMBIGUOUS_BUILD_CONTEXT");
  assert(typeof env.CLOUDFLARE_API_TOKEN==="string"&&env.CLOUDFLARE_API_TOKEN.length>=20&&!env.CF_API_TOKEN,"SCOPED_TOKEN_REQUIRED");
 }else{
  assert.equal(env.WORKERS_CI,"1","PRIVATE_CLOUDFLARE_BUILD_REQUIRED");assert.equal(env.WORKERS_CI_BRANCH,branch,"ADMIN_BRANCH_REQUIRED");assert.equal(env.WORKERS_CI_COMMIT_SHA,head,"BUILD_COMMIT_MISMATCH");
 }
 if(env.CLOUDFLARE_ACCOUNT_ID)assert.equal(env.CLOUDFLARE_ACCOUNT_ID,account,"ACCOUNT_MISMATCH");
 assert(/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(env.LCM_PROD_PUBLISHABLE_KEY||"")&&!env.LCM_PROD_PUBLISHABLE_KEY.includes("SYNTHETIC")&&!env.LCM_PROD_PUBLISHABLE_KEY.includes("PLACEHOLDER"),"PROD_PUBLIC_KEY_REQUIRED");
 assert(/^[a-f0-9]{64}$/.test(env.LCM_PROD_SNAPSHOT_DIGEST||""),"SNAPSHOT_DIGEST_REQUIRED");
 return true;
}
function isolated(env,tmp){const out={};for(const k of ["PATH","HOME","LANG","LC_ALL","TZ","USER","LOGNAME","SHELL","TERM","npm_config_cache","NPM_CONFIG_CACHE"])if(env[k])out[k]=env[k];return {...out,TMPDIR:tmp,CI:"true",GIT_TERMINAL_PROMPT:"0",GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",GIT_NO_REPLACE_OBJECTS:"1",GIT_NO_LAZY_FETCH:"1",GIT_ASKPASS:"/bin/false"};}
function call(cmd,args,cwd,env,label){const r=spawnSync(cmd,args,{cwd,env,encoding:"utf8",maxBuffer:32*1024*1024,stdio:["ignore","pipe","pipe"]});if(r.status!==0){
 if(label==="ADMIN_VERSION_UPLOAD_FAILED"){
  // Fixed labels/codes only: never echo Wrangler output (it may contain secrets).
  const report=((r.stderr||"")+"\n"+(r.stdout||"")).replace(/\x1b\[[0-?]*[ -/]*[@-~]/g,"");
  const checks=[["INVALID_CREDENTIAL",/authentication error|invalid (?:api )?token|unauthorized|invalid request headers|not authenticated|permission denied|forbidden/i],["MISSING_PERMISSION",/insufficient permissions|not authorized|requires? .*permission|not allowed|access denied/i],["REMOTE_CONFLICT",/strict mode|conflicting remote|remote changes|last deployed via|overwrite|last published/i],["SECRET_CONFIGURATION",/missing required secret|required secrets|secret.*not found/i],["ASSET_UPLOAD",/asset upload|assets upload|upload session|asset manifest/i],["NONINTERACTIVE",/non.interactive|confirmation|prompt/i],["CLI_ARGUMENT",/unknown argument|unknown option|invalid option/i],["NETWORK",/network error|fetch failed|timeout|ECONN|ENOTFOUND/i],["ACCOUNT",/account id|account identifier|account not found/i],["NPM",/npm error|npm ERR!/i]];
  const categories=checks.filter(([,re])=>re.test(report)).map(([x])=>x);
  const codes=[...new Set([...report.matchAll(/(?:\[code:\s*|\b(?:error\s+)?code\s*[:=]\s*|\bHTTP\s+)([0-9]{3,6})\b/gi)].map(x=>x[1]))].slice(0,10);
  const sanitize=line=>{
   let out=line;
   for(const v of [env.CLOUDFLARE_API_TOKEN,env.CF_API_TOKEN])if(v)out=out.split(v).join("[REDACTED]");
   return out.replace(/https?:\/\/\S+/g,"[URL]").replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g,"[EMAIL]").replace(/(?:\/[^\s:"'<>]+){2,}/g,"[PATH]").replace(/[A-Za-z0-9_-]{20,}/g,"[REDACTED]").replace(/["'`][^"'`\n]{1,160}["'`]/g,"[VALUE]").trim().slice(0,220);
  };
  const headlines=report.split("\n").filter(l=>/\[ERROR\]|^\s*(?:Error:|error:|npm ERR!|npm error)/i.test(l)).slice(0,2).map(sanitize);
  console.error("LCM_UPLOAD_DIAGNOSTIC: "+JSON.stringify({exit:r.status,categories,codes,headlines,stdoutBytes:Buffer.byteLength(r.stdout||""),stderrBytes:Buffer.byteLength(r.stderr||"")}));
 }
 throw new Error(label);
 }return r.stdout||"";}
function checkout(work,env,label,remote,rev,extras=[],main=false){
 const dir=path.join(work,label);fs.mkdirSync(dir,{mode:0o700});const git=(...a)=>call("git",a,dir,env,"PINNED_GIT_"+label.toUpperCase()+"_FAILED").trim();
 git("init","--quiet");git("remote","add","origin",remote);
 if(main){git("fetch","--no-tags","--depth=1","origin","refs/heads/main:refs/heads/main");assert.equal(git("rev-parse","refs/heads/main"),rev,"CANONICAL_MAIN_MOVED");}
 else git("fetch","--no-tags","--depth=1","origin",rev);
 for(const x of extras)git("fetch","--no-tags","--depth=1","origin",x);
 git("checkout","--detach","--quiet",rev);assert.equal(git("rev-parse","HEAD"),rev,"PINNED_GIT_REVISION_MISMATCH");
 return dir;
}
function privatePath(work,result,p){const dir=fs.realpathSync(result[p]);assert(dir.startsWith(work+path.sep)&&fs.statSync(dir).isDirectory(),"PRIVATE_PATH_REQUIRED");return dir;}
function uploadArgs(placeholderOverride=false){return ["exec","--offline","--yes","--package="+wrangler,"--","wrangler","versions","upload","--config","wrangler.prod-admin.json","--name",TARGET.worker,"--keep-vars",...(placeholderOverride===true?[]:["--strict"]),"--message","LCM private administrative PROD candidate; no traffic promotion"];}
function verifyGithubRequest(env){
 if(env.GITHUB_ACTIONS!=="true")return false;
 const request=JSON.parse(fs.readFileSync(path.join(root,"03g10/admin-upload-request.json"),"utf8"));
 const override=request.placeholderOverride===remoteGuard.placeholder;
 const keys=["baseRevision","kind","nonce","snapshotDigest","worker"];if(override)keys.push("placeholderOverride");
 assert.deepEqual(Object.keys(request).sort(),keys.sort(),"UPLOAD_REQUEST_SHAPE");
 if(override)assert.equal(env.LCM_PROD_ADMIN_PLACEHOLDER_UPLOAD,"explicit-confirmed-dashboard-placeholder-once","PLACEHOLDER_OVERRIDE_APPROVAL_REQUIRED");
 else assert(!env.LCM_PROD_ADMIN_PLACEHOLDER_UPLOAD,"UNEXPECTED_OVERRIDE_APPROVAL");
 assert.equal(request.kind,"lcm-prod-admin-version-upload-v1");assert.equal(request.worker,TARGET.worker);assert.equal(request.baseRevision,base);
 assert.equal(request.snapshotDigest,env.LCM_PROD_SNAPSHOT_DIGEST);assert.match(request.nonce,/^[0-9a-f-]{36}$/);return override;
}
async function run(env){
 const head=call("git",["rev-parse","HEAD"],root,isolated(env,os.tmpdir()),"HEAD_FAILED").trim();guard(env,head,process.versions.node);const placeholderOverride=verifyGithubRequest(env);
 const work=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-prod-admin-cf-"));fs.chmodSync(work,0o700);const safe=isolated(env,work);
 try{
  console.log("LCM_UPLOAD_STAGE: PINNED_CHECKOUT");
  const institutional=checkout(work,safe,"main",site,base,[],true);
  const op=checkout(work,safe,"operational",site,operational,[base]);
  const ref=checkout(work,safe,"reference",site,reference);
  const src=checkout(work,safe,"sandbox",sandbox,stageRev,[sourceRev]);
  console.log("LCM_UPLOAD_STAGE: DEPENDENCIES");
  call("npm",["ci","--ignore-scripts","--no-audit","--no-fund"],op,safe,"DEPENDENCIES_FAILED");
  call("npm",["exec","--yes","--package="+wrangler,"--","wrangler","--version"],root,safe,"WRANGLER_INSTALL_FAILED");
  console.log("LCM_UPLOAD_STAGE: MIGRATION");
  const migration=privatePath(work,JSON.parse(call(process.execPath,[path.join(src,"tools/migration/prepare-migration-package.cjs"),institutional],src,safe,"MIGRATION_FAILED")),"outputDirectory");
  console.log("LCM_UPLOAD_STAGE: STAGING");
  const stage=privatePath(work,JSON.parse(call(process.execPath,[path.join(src,"tools/migration/stage-dev-release.cjs"),institutional,migration],src,safe,"STAGE_FAILED")),"privateDirectory");
  console.log("LCM_UPLOAD_STAGE: COMPOSITION");
  const output=call(process.execPath,[path.join(root,"03g10/compose-prod-admin.cjs"),op,ref,stage],root,{...safe,LCM_PROD_ADMIN_BUILD:"explicit-private-admin-only",LCM_PROD_PUBLISHABLE_KEY:env.LCM_PROD_PUBLISHABLE_KEY},"COMPOSE_FAILED");
  console.log("LCM_UPLOAD_STAGE: RECEIPT_VALIDATION");
  const lines=output.split("\n").filter(x=>x.startsWith("LCM_PROD_RESULT "));assert.equal(lines.length,1,"COMPOSE_RECEIPT_MISSING");
  const result=JSON.parse(lines[0].slice(16)),dest=privatePath(work,result,"privateDirectory");
  assert.equal(result.worker,TARGET.worker);assert.equal(result.snapshotDigest,env.LCM_PROD_SNAPSHOT_DIGEST,"SNAPSHOT_DIGEST_MISMATCH");assert.equal(result.baseline,base);assert.equal(result.synthetic,false);assert.equal(result.publicationEnabled,false);assert.equal(result.invitesEnabled,false);assert.equal(result.profileWritesEnabled,false);
  const c=JSON.parse(fs.readFileSync(path.join(dest,"wrangler.prod-admin.json")));assert.equal(c.name,TARGET.worker);assert.equal(c.assets.run_worker_first,true);assert.equal(c.preview_urls,false);assert(!c.routes&&!c.route&&!c.env&&!c.account_id);
  console.log("LCM_UPLOAD_STAGE: DRY_RUN");
  call("npm",["exec","--offline","--yes","--package="+wrangler,"--","wrangler","deploy","--dry-run","--config","wrangler.prod-admin.json","--name",TARGET.worker],dest,safe,"DRY_RUN_FAILED");
  console.log("LCM administrative snapshot digest: "+result.snapshotDigest);
  const uploadEnv={...safe,CLOUDFLARE_ACCOUNT_ID:account};for(const k of ["CLOUDFLARE_API_TOKEN","CF_API_TOKEN","WORKERS_CI","WORKERS_CI_BUILD_UUID","WORKERS_CI_COMMIT_SHA","WORKERS_CI_BRANCH"])if(env[k])uploadEnv[k]=env[k];
  let before;
  if(placeholderOverride){
   console.log("LCM_UPLOAD_STAGE: REMOTE_PLACEHOLDER_GUARD");
   before=await remoteGuard.readState(uploadEnv.CLOUDFLARE_API_TOKEN);remoteGuard.before(before);
   console.log("LCM_REMOTE_PRE_UPLOAD: exact placeholder; six secrets; previews disabled");
  }
  console.log("LCM_UPLOAD_STAGE: AUTHORIZED_UPLOAD");
  const raw=call("npm",uploadArgs(placeholderOverride),dest,uploadEnv,"ADMIN_VERSION_UPLOAD_FAILED");const ids=[...raw.matchAll(/(?:Version ID|Version ID:|Current Version ID)\s*:?\s*([a-f0-9-]{36})/gi)].map(x=>x[1]);
  if(placeholderOverride){
   const verified=remoteGuard.after(await remoteGuard.readState(uploadEnv.CLOUDFLARE_API_TOKEN),before);
   if(ids.length)assert.equal(ids.at(-1),verified,"UPLOAD_VERSION_RECEIPT_MISMATCH");
   console.log("LCM_REMOTE_POST_UPLOAD: one new version, active placeholder retained, six secrets retained, previews disabled");
   console.log("Uploaded administrative version "+verified);
  }else console.log(ids.length?"Uploaded administrative version "+ids.at(-1):"Administrative upload returned success; verify ID in dashboard.");
 }finally{fs.rmSync(work,{recursive:true,force:true});}
}
module.exports={guard,isolated,uploadArgs,branch,account};
if(require.main===module){(async()=>{try{assert(process.argv.length===3&&process.argv[2]==="--upload","EXPLICIT_UPLOAD_REQUIRED");await run(process.env);}catch(e){const safeLabel=String(e.message).split("\n")[0];console.error("LCM_ADMIN_BUILD_STOPPED:",/^[A-Z][A-Z0-9_]*$/.test(safeLabel)?safeLabel:e.code??e.name);process.exitCode=1;}})();}
