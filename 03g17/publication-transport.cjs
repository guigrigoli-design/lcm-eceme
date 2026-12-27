"use strict";
// DEV candidate. Must be placed behind existing Cloudflare Access and server session verification.
// No publication, merge, deploy, GitHub writer, or direct DB credentials.
const {createHmac}=require("node:crypto");
const ORIGIN="https://myfgimscxvczmkhxunij.supabase.co";
const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const DIG=/^[a-f0-9]{64}$/, SHA=/^[a-f0-9]{40}$/;
const paths=new Set(["data_news.json","data_events.json"]);
const flags=Object.freeze({publicationEnabled:false,writeEnabled:false,mergeEnabled:false,deployEnabled:false,requiresHumanReview:true});
const fail=c=>{throw Error(c);};
const exact=(v,ks)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const valid=(r)=>r?.role==="administrator"&&r.aal==="aal2"&&r.active===true&&r.sessionValid===true&&UUID.test(r.userId||"")&&UUID.test(r.sessionId||"");
function createPublicationTransport(c){
 if(!exact(c,["mode","authOrigin","publishableKey","secret","verifySession","prepare","readHead","request","now","canonicalRevision"])||c.mode!=="dev-publication-candidate"||c.authOrigin!==ORIGIN||!/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(c.publishableKey||"")||!DIG.test(c.secret||"")||!SHA.test(c.canonicalRevision||"")||![c.verifySession,c.prepare,c.readHead,c.request,c.now].every(f=>typeof f==="function"))fail("DEV_PUBLICATION_CONFIGURATION_REQUIRED");
 const config=Object.freeze({...c});
 async function auth(b){
  if(typeof b!=="string"||!b||b.length>16384)fail("FORBIDDEN");
  const a=await config.verifySession(b);if(!valid(a))fail("FORBIDDEN");
  return {userId:a.userId,sessionId:a.sessionId};
 }
 async function check(b,a){const k=await auth(b);if(k.userId!==a.userId||k.sessionId!==a.sessionId)fail("FORBIDDEN");}
 async function head(){if(await config.readHead()!==config.canonicalRevision)fail("STALE_BASE");}
 async function rpc(b,a,op,p,expected){
  await check(b,a);await head();await check(b,a);
  const issuedAt=config.now();if(!Number.isSafeInteger(issuedAt))fail("SERVICE_UNCONFIRMED");
  const signed=JSON.stringify({kind:"lcm-dev-publication-v1",actor:a.userId,session:a.sessionId,issuedAt,op,baseSha:config.canonicalRevision,...p});
  const proof=createHmac("sha256",config.secret).update(signed).digest("hex");
  let response;
  try{response=await config.request(ORIGIN+"/rest/v1/rpc/lcm_dev_publication_v1",{method:"POST",redirect:"manual",cache:"no-store",headers:{apikey:config.publishableKey,Authorization:"Bearer "+b,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({p_request:signed,p_proof:proof}),signal:AbortSignal.timeout(8000)});}catch{fail("PUBLICATION_STORE_UNCONFIRMED");}
  if(response?.status!==200||response.redirected||!response.body)fail("PUBLICATION_STORE_UNCONFIRMED");
  let json;try{
   const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let raw="",n=0;
   try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>8192){void reader.cancel().catch(()=>{});fail("PUBLICATION_STORE_UNCONFIRMED");}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{reader.releaseLock();}
   json=JSON.parse(raw);
  }catch{fail("PUBLICATION_STORE_UNCONFIRMED");}
  await check(b,a);
  if(exact(json,["status"])&&["forbidden","conflict","not_found","stale","invalid"].includes(json.status))fail(json.status.toUpperCase());
  if(!exact(json,["status","digest"])||json.status!==expected||json.digest!==p.digest)fail("PUBLICATION_STORE_UNCONFIRMED");
  return {digest:json.digest,state:json.status,...flags};
 }
 async function submit(input){
  if(!exact(input,["bearer","request","approvedDigest"])||!DIG.test(input.approvedDigest||"")||!exact(input.request,["id","expectedVersion","expectedContentDigest"])||!UUID.test(input.request.id||"")||!Number.isInteger(input.request.expectedVersion)||input.request.expectedVersion<1||input.request.expectedVersion>20||!DIG.test(input.request.expectedContentDigest||""))fail("INVALID_REQUEST");
  const {bearer:b,request:r,approvedDigest}=input,a=await auth(b);await head();
  const p=await config.prepare({bearer:b,request:{...r}});
  if(!p||p.kind!=="lcm-pilot-review-proposal-v1"||p.synthetic!==true||Object.entries(flags).some(([k,v])=>p[k]!==v)||p.proposalDigest!==approvedDigest||!DIG.test(p.reviewPlanDigest||"")||p.draftId!==r.id||p.version!==r.expectedVersion||p.contentDigest!==r.expectedContentDigest||!paths.has(p.path)||p.canonicalRevision!==config.canonicalRevision||!SHA.test(p.historicalRevision||"")||!DIG.test(p.historicalDigest||""))fail("INVALID_PROPOSAL");
  return rpc(b,a,"submit",{digest:p.proposalDigest,planDigest:p.reviewPlanDigest,draftId:p.draftId,version:p.version,contentDigest:p.contentDigest,path:p.path,historicalRevision:p.historicalRevision,historicalDigest:p.historicalDigest},"submitted");
 }
 // An explicit independent review must be confirmed against the exact proposal digest.
 // The DB bridge rechecks ownership, author separation, state and draft freshness.
 async function review(input){
  if(!exact(input,["bearer","proposalDigest","confirmedDigest","decision"])||!DIG.test(input.proposalDigest||"")||input.confirmedDigest!==input.proposalDigest||!["approve","reject"].includes(input.decision))fail("INVALID_REQUEST");
  const a=await auth(input.bearer);
  return rpc(input.bearer,a,"review",{digest:input.proposalDigest,decision:input.decision},input.decision==="approve"?"approved":"rejected");
 }
 return Object.freeze({submit,review});
}
module.exports={createPublicationTransport};
