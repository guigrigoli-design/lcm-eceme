"use strict";
// Server-only DEV observer. Reuses the pinned Access verifier and 03G.18P.
// This adapter never forwards cookies, identity headers, or an Access assertion.
const {createAccessVerifier}=require("./private-runtime/dev-access-verifier.cjs");
const {composeObserver}=require("../03g18p/observer-composed.cjs");
const ORIGIN="https://lcm-eceme-dev.guigrigoli.workers.dev",AUTH="https://myfgimscxvczmkhxunij.supabase.co";
const ROUTE="/api/admin/publication/observe",LIMIT=22,MAX_BODY=512,MAX_CONCURRENT=4;
const ENABLE="explicit-dev-observer-only-v1";
const DIG=/^[a-f0-9]{64}$/,SHA=/^[a-f0-9]{40}$/;
const exact=(o,k)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const headers={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store, private","Pragma":"no-cache","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'","Cross-Origin-Resource-Policy":"same-origin"};
const response=(status,body,extra={})=>new Response(JSON.stringify(body),{status,headers:{...headers,...extra}});
const denied=(status,error,extra)=>response(status,{ok:false,error},extra);
const err=code=>Object.assign(Error(code),{code});
const flags={readOnly:true,requiresHumanReview:true,independentHumanReviewConfirmed:false,publicationEnabled:false,writeEnabled:false,mergeEnabled:false,deployEnabled:false,retryAllowed:false};
const metadata=["kind","proposalDigest","planDigest","contentDigest","path","baseSha","version","state","own","draftCurrent","currentApprovedObserved","historyLength","changeCount",...Object.keys(flags)];
function safeResult(v,id){
 return exact(v,metadata)&&v.kind==="lcm-dev-observation-v1"&&v.proposalDigest===id&&DIG.test(v.planDigest)&&DIG.test(v.contentDigest)&&SHA.test(v.baseSha)&&["data_news.json","data_events.json"].includes(v.path)&&["submitted","approved","rejected"].includes(v.state)&&Number.isInteger(v.version)&&v.version>=1&&v.version<=20&&typeof v.own==="boolean"&&typeof v.draftCurrent==="boolean"&&v.currentApprovedObserved===(v.state==="approved"&&v.draftCurrent)&&v.historyLength===(v.state==="submitted"?1:2)&&Number.isInteger(v.changeCount)&&v.changeCount>0&&Object.entries(flags).every(([k,x])=>v[k]===x);
}
async function body(req){
 const n=req.headers.get("content-length");
 if(n!==null&&(!/^\d+$/.test(n)||Number(n)>MAX_BODY))throw err("BODY_TOO_LARGE");
 if(!req.body)throw err("INVALID_REQUEST");
 const reader=req.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let size=0,raw="",timer;
 const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(err("BODY_TIMEOUT")),2500);});
 try{
  for(;;){const {done,value}=await Promise.race([reader.read(),timeout]);if(done)break;size+=value.byteLength;if(size>MAX_BODY)throw err("BODY_TOO_LARGE");raw+=decoder.decode(value,{stream:true});}
  const data=JSON.parse(raw+decoder.decode());if(!exact(data,["proposalDigest"])||typeof data.proposalDigest!=="string"||!DIG.test(data.proposalDigest))throw err("INVALID_REQUEST");return data.proposalDigest;
 }catch(e){void reader.cancel().catch(()=>{});throw e;}finally{clearTimeout(timer);reader.releaseLock();}
}
function createObserverHttp(c){
 if(!exact(c,["mode","origin","authOrigin","publishableKey","secret","draftSecret","readToken","teamOrigin","audience","allowedEmail","request","now"])||c.mode!==ENABLE||c.origin!==ORIGIN||c.authOrigin!==AUTH||typeof c.draftSecret!=="string"||!DIG.test(c.draftSecret)||c.secret===c.draftSecret||typeof c.request!=="function"||typeof c.now!=="function")throw err("OBSERVER_HTTP_CONFIG_REQUIRED");
 const cfg=Object.freeze({...c});
 const observerConfig=request=>({mode:"dev-inspection-only-v1",authOrigin:cfg.authOrigin,publishableKey:cfg.publishableKey,secret:cfg.secret,readToken:cfg.readToken,request,now:cfg.now});
 const accessConfig=request=>({teamOrigin:cfg.teamOrigin,audience:cfg.audience,allowedEmail:cfg.allowedEmail,request,now:cfg.now});
 // Validate server bindings while activation is still fail-closed; no network.
 composeObserver(observerConfig(()=>{throw err("CONFIG_ONLY");}));createAccessVerifier(accessConfig(()=>{throw err("CONFIG_ONLY");}));
 let inFlight=0;
 return async function handle(req){
  let u;try{u=new URL(req.url);}catch{return denied(400,"INVALID_REQUEST");}
  if(u.origin!==ORIGIN||u.pathname!==ROUTE||u.search||u.hash)return denied(404,"NOT_FOUND");
  if(req.method!=="POST")return denied(405,"METHOD_NOT_ALLOWED",{Allow:"POST"});
  if(req.headers.get("origin")!==ORIGIN||["cross-site","same-site"].includes(req.headers.get("sec-fetch-site")))return denied(403,"FORBIDDEN");
  const m=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(req.headers.get("authorization")||"");
  if(!m||m[1].length>16384)return denied(401,"AUTH_REQUIRED",{"WWW-Authenticate":"Bearer"});
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get("content-type")||""))return denied(415,"UNSUPPORTED_MEDIA_TYPE");
  if(inFlight>=MAX_CONCURRENT)return denied(503,"CAPACITY_EXCEEDED");
  inFlight++;
  let calls=0,budget=false;
  const bounded=(url,o)=>{if(calls>=LIMIT){budget=true;throw err("RESOURCE_BUDGET_EXCEEDED");}calls++;return cfg.request(url,o);};
  try{
   const verify=createAccessVerifier(accessConfig((url,o)=>{
    const h=new Headers(o.headers);
    if(url!==cfg.teamOrigin+"/cdn-cgi/access/certs"||o.method!=="GET"||o.redirect!=="manual"||o.cache!=="no-store"||!o.signal||o.body!==undefined||[...h.keys()].join(",")!=="accept")throw err("ACCESS_TRANSPORT_DENIED");
    return bounded(url,o);
   }));
   let access;try{access=await verify(req.headers.get("cf-access-jwt-assertion"));}catch{return denied(403,"FORBIDDEN");}
   let id;try{id=await body(req);}catch(e){return e.code==="BODY_TOO_LARGE"?denied(413,"BODY_TOO_LARGE"):e.code==="BODY_TIMEOUT"?denied(408,"BODY_TIMEOUT"):denied(400,"INVALID_REQUEST");}
   if(cfg.now()>=access.expiresAt)return denied(403,"FORBIDDEN");
   let result;try{result=await composeObserver(observerConfig(bounded)).inspect({bearer:m[1],proposalDigest:id});}catch(e){
    if(budget)return denied(503,"RESOURCE_BUDGET_EXCEEDED");
    if(cfg.now()>=access.expiresAt||e?.code==="FORBIDDEN")return denied(403,"FORBIDDEN");
    if(["STALE_BASE","STALE","PLAN_MISMATCH","HISTORY_MISMATCH","INVALID_INSPECTION","CONFLICT"].includes(e?.code))return denied(409,"OBSERVATION_CONFLICT");
    if(e?.code==="NOT_FOUND")return denied(404,"NOT_FOUND");
    return denied(503,"OBSERVATION_UNCONFIRMED");
   }
   if(cfg.now()>=access.expiresAt)return denied(403,"FORBIDDEN");
   if(budget||calls>LIMIT||!safeResult(result,id))return denied(503,"OBSERVATION_UNCONFIRMED");
   return response(200,{ok:true,data:result});
  }finally{inFlight--;}
 };
}
module.exports={createObserverHttp,ORIGIN,AUTH,ROUTE,LIMIT,ENABLE};
