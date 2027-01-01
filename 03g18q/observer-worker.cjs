"use strict";
// Add exactly one route to an existing DEV worker, without changing the prior
// handler or enabling its write routes. Explicit trusted server-only binding.
const {createObserverHttp,ORIGIN,AUTH,ROUTE,ENABLE}=require("./observer-http.cjs");
const fail=(code,status=503)=>new Response(JSON.stringify({ok:false,error:code}),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'"}});
function mountObserver(base,{request,now}){
 if(typeof base?.fetch!=="function"||typeof request!=="function"||typeof now!=="function")throw Error("TRUSTED_DEV_WORKER_REQUIRED");
 const fields=["LCM_DEV_OBSERVER_MODE","LCM_DEV_PUBLISHABLE_KEY","LCM_DEV_PUBLICATION_HMAC_SECRET","LCM_DEV_DRAFT_HMAC_SECRET","LCM_DEV_CANONICAL_GITHUB_READ_TOKEN","LCM_ACCESS_TEAM_ORIGIN","LCM_ACCESS_AUDIENCE","LCM_ACCESS_ALLOWED_EMAIL"];
 let cached=null;
 return Object.freeze({async fetch(req,env,ctx){
  let u;try{u=new URL(req.url);}catch{return fail("INVALID_REQUEST",400);}
  if(u.pathname!==ROUTE)return base.fetch(req,env,ctx);
  if(u.origin!==ORIGIN||u.search||u.hash)return fail("NOT_FOUND",404);
  if(env?.LCM_DEV_OBSERVER_MODE!==ENABLE)return fail("OBSERVER_DISABLED",404);
  try{
   const v=fields.map(k=>env[k]);
   if(!cached||v.some((x,i)=>x!==cached.v[i])){
    const handler=createObserverHttp({mode:v[0],origin:ORIGIN,authOrigin:AUTH,publishableKey:v[1],secret:v[2],draftSecret:v[3],readToken:v[4],teamOrigin:v[5],audience:v[6],allowedEmail:v[7],request,now});
    cached={v,handler};
   }
   return await cached.handler(req);
  }catch{return fail("SERVICE_UNCONFIRMED");}
 }});
}
module.exports={mountObserver};
