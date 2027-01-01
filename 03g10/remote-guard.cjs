"use strict";
const assert=require("node:assert/strict");
const account="58147ee8ef7ecc06c7518d1698707f7d",worker="lcm-eceme-admin-prod",id="6c92980d73c7460fbf107553b62a5a24",placeholder="75a01d30-bde4-4292-ba28-6c6b3bee6345";
const required=["LCM_PROD_PUBLISHABLE_KEY","LCM_PROD_SNAPSHOT_DIGEST","LCM_PROD_ACCESS_TEAM_ORIGIN","LCM_PROD_ACCESS_AUDIENCE","LCM_PROD_ACCESS_ALLOWED_EMAIL","LCM_PROD_DRAFT_HMAC_SECRET"].sort();
const root="https://api.cloudflare.com/client/v4/accounts/"+account,script="/workers/scripts/"+worker;
async function readState(token,fetcher=fetch){
 assert(typeof token==="string"&&token.length>=20,"SCOPED_TOKEN_REQUIRED");
 async function read(path,label){
  const r=await fetcher(root+path,{method:"GET",redirect:"error",headers:{Authorization:"Bearer "+token,Accept:"application/json"},signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw new Error(label+"_HTTP_"+r.status);
  const b=await r.json();assert.equal(b.success,true,label+"_FAILED");return b.result;
 }
 const [verified,versions,deployments,secrets,subdomain]=await Promise.all([read("/tokens/verify","TOKEN_VERIFY"),read(script+"/versions","VERSION_LIST"),read(script+"/deployments","DEPLOYMENT_LIST"),read(script+"/secrets","SECRET_NAMES"),read(script+"/subdomain","SUBDOMAIN")]);
 return {activeToken:verified?.status==="active",versions:versions?.items?.map(x=>x.id),current:deployments?.deployments?.[0]?.versions?.map(x=>({id:x.version_id,percentage:x.percentage})),secretNames:Array.isArray(secrets)?secrets.filter(x=>x.type==="secret_text").map(x=>x.name).sort():null,secretCount:Array.isArray(secrets)?secrets.length:null,enabled:subdomain?.enabled,previews:subdomain?.previews_enabled};
}
function common(s){
 assert.equal(s.activeToken,true,"TOKEN_NOT_ACTIVE");
 assert.deepEqual(s.current,[{id:placeholder,percentage:100}],"ACTIVE_VERSION_CHANGED");
 assert.equal(s.secretCount,6,"SECRET_COUNT_CHANGED");assert.deepEqual(s.secretNames,required,"SECRET_NAMES_CHANGED");
 assert.equal(s.enabled,true,"PROTECTED_HOST_CHANGED");assert.equal(s.previews,false,"PREVIEWS_CHANGED");
}
function before(s){common(s);assert.equal(s.versions?.length,2,"VERSION_HISTORY_CHANGED");assert(s.versions.includes(placeholder),"PLACEHOLDER_MISSING");return true;}
function after(s,prev){common(s);assert.equal(s.versions?.length,3,"NEW_VERSION_COUNT_UNEXPECTED");assert(prev.versions.every(x=>s.versions.includes(x)),"PREVIOUS_VERSIONS_MISSING");const added=s.versions.filter(x=>!prev.versions.includes(x));assert.equal(added.length,1,"NEW_VERSION_ID_UNEXPECTED");assert.match(added[0],/^[a-f0-9-]{36}$/);return added[0];}
module.exports={readState,before,after,required,placeholder};
if(require.main===module){(async()=>{try{const s=await readState(process.env.CLOUDFLARE_API_TOKEN);const ok=before(s);console.log("LCM_REMOTE_PREFLIGHT "+JSON.stringify({passed:ok,active:s.current[0],versionCount:s.versions.length,secretCount:s.secretCount,previewsEnabled:s.previews,hostEnabled:s.enabled}));}catch(e){console.log("LCM_REMOTE_PREFLIGHT_FAILED "+String(e.message).split("\n")[0].replace(/[^A-Z0-9_]/g,"").slice(0,80));process.exitCode=1;}})();}
