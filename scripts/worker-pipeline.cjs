"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{spawnSync}=require("node:child_process");
const root=path.resolve(__dirname,"..");
const PROD="https://fskzxgkvblyltxkkjmqs.supabase.co";
function selectProfile(env){
 const profile=env.LCM_WORKER_PROFILE||"public";
 assert.ok(["public","authenticated"].includes(profile),"Invalid LCM_WORKER_PROFILE; aborting");
 if(profile==="public")return {profile,config:"wrangler.jsonc",env:{...env}};
 assert.equal(env.LCM_RELEASE_BUILD,"explicit-candidate-only","Authenticated release requires explicit opt-in");
 const key=env.LCM_PROD_PUBLISHABLE_KEY;
 assert.ok(typeof key==="string"&&/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key)&&!key.includes("SYNTHETIC_TEST_ONLY"),"A real PROD publishable key is required");
 return {profile,config:"wrangler.auth-release.jsonc",key,env:{...env,LCM_PREVIEW_MODE:"production-candidate",LCM_PREVIEW_PRESENTATION:"institutional",LCM_PREVIEW_INVITES:"false",LCM_PREVIEW_URL:PROD,LCM_PREVIEW_PUBLIC_KEY:key}};
}
async function verifyAuthSettings(key,request=fetch){
 let response;
 try{response=await request(PROD+"/auth/v1/settings",{headers:{apikey:key},redirect:"error",signal:AbortSignal.timeout(15000)});}
 catch{throw Error("PROD Auth settings unavailable");}
 if(!response.ok)throw Error("PROD Auth settings rejected: HTTP "+response.status);
 const d=await response.json();
 const anonymous=[d.anonymous_users,d.external?.anonymous_users].filter(x=>typeof x==="boolean");
 assert.ok(d.disable_signup===true&&d.mailer_autoconfirm===false&&d.external?.email===true&&anonymous.includes(false)&&!anonymous.includes(true),"PROD Auth policy failed: registration, anonymous access, confirmation or email provider");
 console.log("PASS PROD Auth public policy (read-only)");
}
function run(cmd,args,env){
 const result=spawnSync(cmd,args,{cwd:root,env,stdio:"inherit",shell:process.platform==="win32"});
 if(result.error||result.status!==0)throw Error("Pipeline step failed: "+cmd+" "+args.join(" "));
}
function verifyDistribution(plan){
 run("npm",["run","test:dist"],plan.env);
 if(plan.profile==="authenticated"){
  run(process.execPath,["scripts/test-auth-preview-dist.cjs"],plan.env);
  const source=fs.readFileSync(path.join(root,"dist-auth-release/js/auth-dev-config.js"),"utf8");
  const match=source.match(/^window\.LCM_DEV_AUTH=Object\.freeze\((\{[^\n]+\})\);\n$/);
  assert.ok(match,"Unexpected release configuration");
  const c=JSON.parse(match[1]);
  assert.ok(c.url===PROD&&c.publishableKey===plan.key&&c.environment==="production-candidate"&&c.presentation==="institutional"&&c.invitesEnabled===false,"Release configuration does not match approved build settings");
 }
}
async function main(action,env=process.env){
 assert.ok(["build","dry-run","upload"].includes(action),"Invalid pipeline action");
 const plan=selectProfile(env);
 if(plan.profile==="authenticated")await verifyAuthSettings(plan.key);
 if(action==="build"){
  run("npm",["test"],plan.env);
  run("npm",["run","build"],plan.env);
  if(plan.profile==="authenticated"){
   run("npm",["ci","--ignore-scripts","--no-audit","--no-fund"],plan.env);
   run("npm",["run","build:auth-preview"],plan.env);
  }
  verifyDistribution(plan);
 }else{
  verifyDistribution(plan);
  // Upload creates a version only. Never call versions deploy, deploy without dry-run, or triggers deploy.
  const args=action==="upload"?["versions","upload"]:["deploy","--dry-run"];
  run("npx",["--yes","wrangler@4.171.1",...args,"--config",plan.config],plan.env);
 }
 console.log("LCM_WORKER_PIPELINE_OK "+plan.profile+" "+action);
}
module.exports={selectProfile,verifyAuthSettings};
if(require.main===module)main(process.argv[2]).catch(e=>{console.error(e.message);process.exitCode=1;});
