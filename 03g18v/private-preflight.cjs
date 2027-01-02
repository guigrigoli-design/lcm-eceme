"use strict";
// PRIVATE PREPARATION ONLY. Absolutely no upload, promotion, secret creation or settings mutations.
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),{spawnSync}=require("node:child_process");
const SITE="https://github.com/guigrigoli-design/lcm-eceme.git",SANDBOX="https://github.com/guigrigoli-design/lcm-content-sandbox.git";
const BASE="1d04d278528f770bf098d28b4e778600e14f3c6b",OP="49557aac3534b23d14f2f552bec2f67c8ac8eaf2",REF="792fe1c1e430b355a6667c0c3324b8bb05e9c3c8",PUB="dd659697825d71cb91a5d9769c45823e4a5114f9",SOURCE="52ec60d855f08564db9512d34c5edcb61cff3d1c",STAGE="57a997f165762295dbe2ca97a23afa4d3e3d5c4b",MAIN="bff46ab11c3d136a2aaf4b49c339ffc7ca9f1015";
const PINS=[MAIN,OP,REF,PUB,"80f132b97decaf60b674460bc59a9584d4403d19","fe6c08ca6ad4f7d53268b0d097031452e1d74582","49fedcb87144d9f309886c2ea45bafaf3312c65e"];
const DEV="https://myfgimscxvczmkhxunij.supabase.co",ACCOUNT="58147ee8ef7ecc06c7518d1698707f7d",BRANCH="integration/03g9a-dev-functional";
const realKey=k=>typeof k==="string"&&/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(k)&&!/SYNTHETIC|PLACEHOLDER|REHEARSAL|TEST|NOT_A_REAL_KEY/i.test(k);
function guard(env,mode,version=process.versions.node){
 assert.equal(version.split(".")[0],"22","NODE_22_REQUIRED");
 if(mode==="rehearsal"){
  assert.equal(env.LCM_18V_MODE,"explicit-ci-no-upload","CI_ONLY_REQUIRED");
  assert(!Object.keys(env).some(k=>/^(CLOUDFLARE_|CF_API_|LCM_PROD_|LCM_DEV_PUBLISHABLE_KEY|LCM_DEV_.*SECRET|LCM_DEV_.*TOKEN)/i.test(k)),"CREDENTIALS_IN_REHEARSAL");return;
 }
 assert.equal(mode,"private-operational");assert.equal(env.WORKERS_CI,"1","PRIVATE_BUILD_REQUIRED");
 assert.equal(env.WORKERS_CI_BRANCH,BRANCH,"DEV_BRANCH_REQUIRED");assert.equal(env.LCM_DEV_CLOUDFLARE_BUILD,"explicit-private-dev-only","DEV_BUILD_APPROVAL_REQUIRED");assert.match(env.WORKERS_CI_COMMIT_SHA||"",/^[a-f0-9]{40}$/,"COMMIT_REQUIRED");
 if(env.CLOUDFLARE_ACCOUNT_ID)assert.equal(env.CLOUDFLARE_ACCOUNT_ID,ACCOUNT,"ACCOUNT_MISMATCH");
 assert(realKey(env.LCM_DEV_PUBLISHABLE_KEY),"DEV_PUBLISHABLE_KEY_REQUIRED");
 assert(!Object.hasOwn(env,"LCM_DEV_CANONICAL_GITHUB_READ_TOKEN"),"WORKER_TOKEN_MUST_NOT_ENTER_BUILD");
 assert(!Object.hasOwn(env,"LCM_DEV_PUBLICATION_UPLOAD_HMAC"),"UNEXPECTED_UPLOAD_SECRET");
}
function safeEnv(env,work){return {PATH:env.PATH,HOME:path.join(work,"home"),TMPDIR:work,CI:"true",GIT_TERMINAL_PROMPT:"0",GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",GIT_NO_REPLACE_OBJECTS:"1",GIT_NO_LAZY_FETCH:"1",GIT_ASKPASS:"/bin/false",WRANGLER_SEND_METRICS:"false"};}
// Only a canonical cache path travels across isolated processes, never npm auth/config.
function trustedCache(env){
 const candidate=env.LCM_18V_NPM_CACHE||env.npm_config_cache||env.NPM_CONFIG_CACHE||(env.HOME?path.join(env.HOME,".npm"):null);
 if(!candidate||!path.isAbsolute(candidate))return null;
 try{const real=fs.realpathSync(candidate);return fs.statSync(real).isDirectory()&&real!==path.parse(real).root?real:null;}catch{return null;}
}
function npmEnv(env,safe){const cache=trustedCache(env)||path.join(safe.HOME,".npm");return {...safe,NPM_CONFIG_CACHE:cache,NPM_CONFIG_USERCONFIG:path.join(safe.HOME,"npm-user-empty.conf"),NPM_CONFIG_GLOBALCONFIG:path.join(safe.HOME,"npm-global-empty.conf"),NPM_CONFIG_REGISTRY:"https://registry.npmjs.org",NPM_CONFIG_PREFER_OFFLINE:"true",NPM_CONFIG_FETCH_RETRIES:"1"};}
function npmFailure(stderr,spawnCode){
 const match=String(stderr||"").match(/^npm (?:ERR!|error) code ([A-Z][A-Z0-9_]{1,40})\s*$/im);
 // Return only an enumerated error symbol, never registry URLs, paths or error prose.
 const allow=new Set(["EUSAGE","EAI_AGAIN","ENOTFOUND","EACCES","EPERM","ENOENT","EINTEGRITY","ECONNRESET","ECONNREFUSED","ETIMEDOUT","E401","E403","E404","ENOSPC","ERESOLVE","EBADENGINE","ENOTCACHED","EEXIST","ENOTDIR","ERR_INVALID_ARG_TYPE"]);
 if(/double-loading config/.test(stderr||""))return "NPM_CONFIG_DUPLICATE";
 const code=match?.[1]?.toUpperCase()||spawnCode;return allow.has(code)?code:"UNCLASSIFIED";
}
// Resolve the npm CLI installed beside the exact Node binary; avoid executor shims
// that rely on the original HOME or load credentials from profile configuration.
function npmCli(exec=process.execPath){
 const node=fs.realpathSync(exec),candidate=path.resolve(path.dirname(node),"../lib/node_modules/npm/bin/npm-cli.js");
 const real=fs.realpathSync(candidate),metadata=JSON.parse(fs.readFileSync(path.resolve(path.dirname(real),"../package.json"),"utf8"));
 assert.equal(metadata.name,"npm","NPM_CLI_IDENTITY");assert.match(metadata.version,/^\d+\.\d+\.\d+$/,"NPM_VERSION_INVALID");return real;
}
function reuseDependencies(root,op){
 for(const f of ["package.json","package-lock.json"])assert(fs.readFileSync(path.join(root,f)).equals(fs.readFileSync(path.join(op,f))),"DEPENDENCY_LOCK_MISMATCH");
 const source=path.join(root,"node_modules"),dest=path.join(op,"node_modules"),real=fs.realpathSync(source);
 assert.equal(real,source,"DEPENDENCY_ROOT_ALIAS");
 assert(!fs.existsSync(dest),"DEPENDENCY_DESTINATION_EXISTS");
 const lock=JSON.parse(fs.readFileSync(path.join(op,"package-lock.json"),"utf8")).packages;
 const installed=JSON.parse(fs.readFileSync(path.join(source,".package-lock.json"),"utf8")).packages;
 assert(lock&&installed,"DEPENDENCY_MANIFEST_MISSING");
 let count=0;
 for(const [name,entry] of Object.entries(lock)){
  if(!name)continue;
  assert(/^node_modules\/(?:[A-Za-z0-9@._-]+\/)*[A-Za-z0-9._-]+$/.test(name)&&!name.split("/").some(x=>x===".."||x==="."),"DEPENDENCY_PATH_INVALID");
  const recorded=installed[name];
  if(!recorded){assert(entry.optional===true,"REQUIRED_DEPENDENCY_MISSING");continue;}
  assert.equal(recorded.version,entry.version,"DEPENDENCY_VERSION_MISMATCH");assert.equal(recorded.integrity,entry.integrity,"DEPENDENCY_INTEGRITY_MISMATCH");
  const pkg=path.join(root,name,"package.json"),stat=fs.lstatSync(pkg);assert(stat.isFile()&&!stat.isSymbolicLink(),"DEPENDENCY_PACKAGE_INVALID");
  assert.equal(JSON.parse(fs.readFileSync(pkg,"utf8")).version,entry.version,"DEPENDENCY_INSTALLED_VERSION_MISMATCH");count++;
 }
 for(const name of Object.keys(installed))assert(Object.hasOwn(lock,name),"UNDECLARED_DEPENDENCY");
 assert(count>0,"DEPENDENCIES_EMPTY");
 fs.cpSync(source,dest,{recursive:true,verbatimSymlinks:true,filter:f=>{const stat=fs.lstatSync(f);if(stat.isSymbolicLink()){const link=fs.readlinkSync(f),target=fs.realpathSync(f);assert(!path.isAbsolute(link)&&target.startsWith(real+path.sep),"DEPENDENCY_LINK_OUTSIDE_ROOT");}else assert(stat.isFile()||stat.isDirectory(),"DEPENDENCY_SPECIAL_FILE");return true;}});
 return count;
}
function call(cmd,args,cwd,env,label,diagnostic=false){const r=spawnSync(cmd,args,{cwd,env,encoding:"utf8",maxBuffer:32*1024*1024,stdio:["ignore","pipe","pipe"]});if(r.status!==0){const m=(r.stderr||"").split("\n").find(x=>/^LCM_18U_PREPARATION_STOPPED [A-Z0-9_]+$/.test(x));if(m)console.error(m);if(diagnostic)console.error("LCM_18V_NPM_DIAGNOSTIC "+label+" "+npmFailure(r.stderr,r.error?.code)+" STATUS_"+(Number.isInteger(r.status)?r.status:"NONE")+" SIGNAL_"+(r.signal??"NONE"));throw Error(label);}return r.stdout||"";}
function git(cwd,env,...args){return call("git",args,cwd,env,"PINNED_GIT_FAILED").trim();}
function clone(work,safe,name,remote,commits,rev,main=false){const dest=path.join(work,name);fs.mkdirSync(dest,{mode:0o700});git(dest,safe,"init","--quiet");for(const sha of commits)git(dest,safe,"fetch","--depth=1","--no-tags",remote,sha);git(dest,safe,"checkout","--detach","--quiet",rev);assert.equal(git(dest,safe,"rev-parse","HEAD"),rev,"GIT_PIN_MISMATCH");if(main)git(dest,safe,"branch","main",rev);return dest;}
function within(work,p){assert(typeof p==="string","PRIVATE_DIRECTORY_MISSING");const d=fs.realpathSync(p);assert(d.startsWith(work+path.sep)&&fs.statSync(d).isDirectory(),"PRIVATE_RESULT_OUTSIDE_BUILD");return d;}
function marker(raw,name){const hits=raw.split("\n").filter(l=>l.startsWith(name+" "));assert.equal(hits.length,1,"MARKER_UNCONFIRMED");return JSON.parse(hits[0].slice(name.length+1));}
async function verifyDevKey(key,request=fetch){
 assert(realKey(key),"KEY_FORMAT_REJECTED");
 const r=await request(DEV+"/auth/v1/settings",{method:"GET",headers:{apikey:key},redirect:"error",signal:AbortSignal.timeout(15000)});
 assert.equal(r.status,200,"DEV_AUTH_SETTINGS_DENIED");assert(/^application\/json\b/i.test(r.headers.get("content-type")||""),"DEV_AUTH_SETTINGS_NOT_JSON");
 const j=await r.json();assert(j&&typeof j==="object"&&!Array.isArray(j)&&j.external&&typeof j.external==="object","DEV_AUTH_SETTINGS_SHAPE");
 return true;
}
async function run(env,mode){
 guard(env,mode);
 const here=fs.realpathSync(path.join(__dirname,"..")),head=git(here,{PATH:env.PATH,GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null"},"rev-parse","HEAD");
 assert.match(head,/^[a-f0-9]{40}$/);
 const work=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-18v-preflight-"));fs.chmodSync(work,0o700);
 const safe=safeEnv(env,work);fs.mkdirSync(safe.HOME,{mode:0o700});
 let phase="CANONICAL_REFERENCE";
 try{
  assert.equal(git(work,safe,"ls-remote",SITE,"refs/heads/main").split(/\s+/)[0],MAIN,"CANONICAL_MAIN_MOVED");
  // Populate only the ephemeral checkout used by the launcher. No branch or remote changes.
  phase="FETCH_PINS";
  for(const pin of PINS){try{git(here,safe,"cat-file","-e",pin+"^{commit}");}catch{git(here,safe,"fetch","--depth=1","--no-tags",SITE,pin);}}
  phase="CLONE_INPUTS";
  const base=clone(work,safe,"base",SITE,[BASE],BASE,true),op=clone(work,safe,"op",SITE,[BASE,OP],OP),ref=clone(work,safe,"ref",SITE,[REF],REF),publication=clone(work,safe,"publication",SITE,[PUB],PUB),sandbox=clone(work,safe,"sandbox",SANDBOX,[SOURCE,STAGE],STAGE);
  phase="DEPENDENCIES";
  const npm=npmEnv(env,{...safe,PATH:path.dirname(fs.realpathSync(process.execPath))+path.delimiter+safe.PATH});
  for(const f of [npm.NPM_CONFIG_USERCONFIG,npm.NPM_CONFIG_GLOBALCONFIG])fs.writeFileSync(f,"",{mode:0o600,flag:"wx"});
  const cli=npmCli(),npmCall=(args,cwd,label)=>call(process.execPath,[cli,...args],cwd,npm,label,true);
  let dependencyMode="ci-clean-install",dependencyCount=null;
  if(mode==="private-operational"){
   const root=fs.realpathSync(env.LCM_18V_INSTALLED_ROOT);
   assert.equal(git(root,safe,"rev-parse","HEAD"),env.WORKERS_CI_COMMIT_SHA,"DEPENDENCY_CHECKOUT_MISMATCH");
   dependencyCount=reuseDependencies(root,op);dependencyMode="verified-build-install";
  }else{
   npmCall(["ci","--ignore-scripts","--no-audit","--no-fund"],op,"DEPENDENCIES_FAILED");
   const installed=path.join(work,"installed");fs.mkdirSync(installed,{mode:0o700});
   for(const f of ["package.json","package-lock.json"])fs.copyFileSync(path.join(op,f),path.join(installed,f));
   fs.renameSync(path.join(op,"node_modules"),path.join(installed,"node_modules"));
   dependencyCount=reuseDependencies(installed,op);dependencyMode="ci-clean-install-and-verified-copy";
  }
  console.log("LCM_18V_DEPENDENCIES_READY "+dependencyMode);

  phase="WRANGLER_INSTALL";
  const wranglerArgs=["--yes","--package=wrangler@4.171.1","--","wrangler"];
  const version=npmCall(["exec",...wranglerArgs,"--version"],op,"WRANGLER_INSTALL_FAILED").trim();
  assert(version.includes("4.171.1"),"WRANGLER_VERSION_MISMATCH");
  console.log("LCM_18V_WRANGLER_READY");
  phase="STAGE_HISTORICAL";
  const helper=(script,args)=>JSON.parse(call(process.execPath,[path.join(sandbox,script),...args],sandbox,safe,"MIGRATION_STAGE_FAILED"));
  const migration=within(work,helper("tools/migration/prepare-migration-package.cjs",[base]).outputDirectory),stage=within(work,helper("tools/migration/stage-dev-release.cjs",[base,migration]).privateDirectory);
  phase="COMPOSE_PUBLICATION";
  const composed=marker(call(process.execPath,[path.join(publication,"03g17/compose-publication-dev.cjs"),op,ref,stage],publication,{...safe,LCM_DEV_PUBLICATION_BUILD:"explicit-private-synthetic-only"},"COMPOSITION_FAILED"),"LCM_DEV_PUBLICATION_RESULT");
  const bundle=within(work,composed.privateDirectory),pins=path.join(work,"pins");fs.mkdirSync(pins,{mode:0o700});
  phase="COMPOSE_FULL";
  const full=marker(call(process.execPath,[path.join(here,"03g18s/full-bundle.cjs"),here,op,bundle,stage,pins],here,{...safe,LCM_18S_MODE:"explicit-ci-no-upload"},"FULL_BUNDLE_FAILED"),"LCM_18S_RESULT");
  assert.equal(full.assetSummary.count,108);assert.equal(full.assetSummary.digest,"7daba188987e47fff15fd021323d9bfbb655bdf956f7c834e019117da1cbeeb8");
  let prepareEnv={...safe,LCM_18U_MODE:"explicit-ci-no-upload"},keyVerified=false;
  if(mode==="private-operational"){
   phase="VERIFY_DEV_KEY";
   keyVerified=await verifyDevKey(env.LCM_DEV_PUBLISHABLE_KEY);
   prepareEnv={...safe,LCM_18U_MODE:"explicit-private-prepare-no-upload",WORKERS_CI:"1",WORKERS_CI_BRANCH:BRANCH,WORKERS_CI_COMMIT_SHA:env.WORKERS_CI_COMMIT_SHA,LCM_DEV_CLOUDFLARE_BUILD:"explicit-private-dev-only",LCM_DEV_PUBLISHABLE_KEY:env.LCM_DEV_PUBLISHABLE_KEY};
  }
  phase="PREPARE_OPERATIONAL";
  const p=marker(call(process.execPath,[path.join(here,"03g18u/prepare-operational.cjs"),bundle],here,prepareEnv,"OPERATIONAL_PREPARATION_FAILED"),"LCM_18U_PREPARATION");
  assert.equal(p.configTarget,mode==="private-operational"?"lcm-eceme-dev":"lcm-03g18u-local-only");assert.equal(p.upload,false);assert.equal(p.promotion,false);
  const config=mode==="private-operational"?"wrangler.18u-private.json":"wrangler.18u-local-only.json";
  // Dry run only. No Cloudflare token, user credentials, or operational key in command environment or result.
  phase="WRANGLER_DRY_RUN";
  const dry=npmCall(["exec","--offline",...wranglerArgs,"deploy","--dry-run","--config",config,"--outdir",path.join(work,"dry")],bundle,"WRANGLER_DRY_RUN_FAILED");
  assert(dry.includes("--dry-run: exiting now.")&&dry.includes("Total Upload"),"DRY_RUN_UNCONFIRMED");
  return {mode,sourceCommit:head,canonicalMain:MAIN,preparation:p,dependencyMode,dependencyCount,devKeyVerifiedByAuthSettings:keyVerified,wranglerDryRun:true,credentialIsolation:true,noUpload:true,noPromotion:true};
 }catch(e){const code=String(e.message??"").split("\n")[0].trim();console.error("LCM_18V_STAGE_FAILURE "+phase+" "+(/^[A-Z][A-Z0-9_]*$/.test(code)?code:e.code??e.name));throw e;}finally{fs.rmSync(work,{recursive:true,force:true});}
}
module.exports={guard,safeEnv,trustedCache,npmEnv,npmFailure,npmCli,reuseDependencies,verifyDevKey,run,BRANCH};
if(require.main===module){const mode=process.env.LCM_18V_MODE==="explicit-ci-no-upload"?"rehearsal":"private-operational";run(process.env,mode).then(r=>console.log("LCM_18V_NO_UPLOAD "+JSON.stringify(r))).catch(e=>{console.error("LCM_18V_STOPPED",/^[A-Z][A-Z0-9_]*$/.test(e.message)?e.message:e.code??e.name);process.exitCode=1;});}
