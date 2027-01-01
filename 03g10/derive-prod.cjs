"use strict";
// Build/test-only transposition of the already reviewed DEV components.
// No network, credential provisioning, SQL execution, deployment, or reference updates.
const assert=require("node:assert/strict");
const TARGET=Object.freeze({worker:"lcm-eceme-admin-prod",origin:"https://lcm-eceme-admin-prod.guigrigoli.workers.dev",authOrigin:"https://fskzxgkvblyltxkkjmqs.supabase.co",mode:"production-candidate",rpc:"lcm_prod_draft_v1",schema:"lcm_prod_drafts",proofKind:"lcm-prod-draft-v1",vaultName:"lcm_prod_drafts_hmac_v1",secretBinding:"LCM_PROD_DRAFT_HMAC_SECRET"});
const DEV=Object.freeze({worker:"lcm-eceme-dev",origin:"https://lcm-eceme-dev.guigrigoli.workers.dev",authOrigin:"https://myfgimscxvczmkhxunij.supabase.co",mode:"development",rpc:"lcm_dev_draft_v1",schema:"lcm_dev_drafts",proofKind:"lcm-dev-draft-v1",vaultName:"lcm_dev_drafts_hmac_v1",secretBinding:"LCM_DEV_DRAFT_HMAC_SECRET"});
const API=Object.freeze(["/api/admin/snapshot","/api/admin/prepare","/api/admin/admission/prepare","/api/admin/drafts/save","/api/admin/drafts/list","/api/admin/drafts/load","/api/admin/drafts/archive"]);
const subs=[[DEV.origin,TARGET.origin],[DEV.authOrigin,TARGET.authOrigin],['"development"','"production-candidate"'],["'development'","'production-candidate'"],["institutional-dev-","institutional-prod-"],[DEV.proofKind,TARGET.proofKind],[DEV.vaultName,TARGET.vaultName],[DEV.schema,TARGET.schema],[DEV.rpc,TARGET.rpc],[DEV.secretBinding,TARGET.secretBinding],["lcm-dev-drafts:","lcm-prod-drafts:"],["LCM_DEV_PUBLISHABLE_KEY","LCM_PROD_PUBLISHABLE_KEY"],["LCM_DEV_SNAPSHOT_DIGEST","LCM_PROD_SNAPSHOT_DIGEST"],["LCM_ACCESS_TEAM_ORIGIN","LCM_PROD_ACCESS_TEAM_ORIGIN"],["LCM_ACCESS_AUDIENCE","LCM_PROD_ACCESS_AUDIENCE"],["LCM_ACCESS_ALLOWED_EMAIL","LCM_PROD_ACCESS_ALLOWED_EMAIL"],["Central Administrativa — DEV","Central Administrativa — PROD (restrita)"],["Ambiente restrito de homologação. Rascunhos e preparação de propostas, sem publicação.","Central restrita. Rascunhos e preparação de propostas, sem publicação."]];
function once(s,a,b){assert.equal(s.split(a).length,2,"PROD_ANCHOR_CHANGED");return s.replace(a,b);}
function transform(s){
 assert.equal(typeof s,"string");
 for(const [a,b] of subs)s=s.split(a).join(b);
 for(const [a] of subs)assert(!s.includes(a),"DEV_NAMESPACE_REMAINED: "+a);
 return s;
}
function storageAdapter(s){
 s=transform(s);return once(s,"r.drafts.length>20","r.drafts.length>100");
}
function browser(s,p){
 s=transform(s);
 if(p==="lcm-admin/draft-client.js")s=once(s,"r.drafts.length>20","r.drafts.length>100");
 return s;
}
function server(s,p){
 s=transform(s);
 if(p==="tools/dev-worker/runtime.cjs"){
  // Even if the outer Access application is misconfigured, static admin assets
  // must not be returned with an absent/wrong Access application JWT. No fallback.
  s=once(s,'const {createDevAccessHttp}=require("../content-review/dev-access-http.cjs");','const {createDevAccessHttp}=require("../content-review/dev-access-http.cjs"),{createAccessVerifier}=require("../content-review/dev-access-verifier.cjs");');
  s=once(s,'  return env.ASSETS.fetch(req);',`  try{
   const now=()=>Math.floor(Date.now()/1000);
   const verify=createAccessVerifier({teamOrigin:env.LCM_PROD_ACCESS_TEAM_ORIGIN,audience:env.LCM_PROD_ACCESS_AUDIENCE,allowedEmail:env.LCM_PROD_ACCESS_ALLOWED_EMAIL,request:(url,opt)=>fetch(url,opt),now});
   const a=await verify(req.headers.get("cf-access-jwt-assertion"));
   if(now()>=a.expiresAt)return reply(403,"FORBIDDEN");
   const res=await env.ASSETS.fetch(req);if(now()>=a.expiresAt){if(res.body)void res.body.cancel().catch(()=>{});return reply(403,"FORBIDDEN");}
   const headers=new Headers(res.headers);headers.set("Cache-Control","no-store, private");headers.set("X-Robots-Tag","noindex, nofollow, noarchive");headers.set("X-Content-Type-Options","nosniff");headers.set("Referrer-Policy","no-referrer");headers.set("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://fskzxgkvblyltxkkjmqs.supabase.co; base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors 'none'");
   return new Response(res.body,{status:res.status,headers});
  }catch{return reply(403,"FORBIDDEN");}`);
 }
 if(p==="tools/content-review/admin-http.cjs"){
  s=once(s,"INVALID_PROPOSAL:400,","INVALID_PROPOSAL:400,NONCANONICAL_OR_IMMUTABLE:400,DELETE_NOT_SUPPORTED:400,INVALID_TRANSITION:400,DOMAIN_COUNT_IMMUTABLE:400,NO_CHANGES:400,TOO_MANY_CHANGES:400,");
 }
 return s;
}
function storage(s){
 s=transform(s);
 s=once(s,"-- DEV-only candidate. No existing tables, users, invites, publication, or production touched.","-- PROD storage rehearsal only. Apply solely after explicit authorization to LCM-ECEME-PROD.");
 s=once(s,"-- The RPC is fail-closed until an independently provisioned DEV-only Vault secret exists.","-- Fail-closed until independent PROD-only Vault secret exists.");
 // Distinguish active capacity from preserved archive history. Bound total rows,
 // 20 versions per draft, and UTF-8 content bytes per actor. Under the existing actor lock.
 s=once(s,"if (select count(*) from lcm_prod_drafts.drafts where actor_id=actor)>=20 then","if (select count(*) from lcm_prod_drafts.drafts where actor_id=actor)>=100 or (select count(*) from lcm_prod_drafts.drafts where actor_id=actor and not archived)>=20 then");
 s=once(s,"  if current_draft.id is null then\n   if exp<>0", "  if coalesce((select sum(octet_length(content)) from lcm_prod_drafts.versions where actor_id=actor),0)+octet_length(c)>26214400 then return jsonb_build_object('status','limit'); end if;\n  if current_draft.id is null then\n   if exp<>0");
 s=once(s,"  if (select count(*) from lcm_prod_drafts.archive_events", "  if not new_arch and (select count(*) from lcm_prod_drafts.drafts where actor_id=actor and not archived)>=20 then return jsonb_build_object('status','limit'); end if;\n  if (select count(*) from lcm_prod_drafts.archive_events");
 return s;
}
module.exports={TARGET,DEV,API,transform,server,storage,storageAdapter,browser};
