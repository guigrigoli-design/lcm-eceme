"use strict";
// DEV candidate. Must be placed behind existing Cloudflare Access and server session verification.
// No publication, merge, deploy, GitHub writer, or direct DB credentials.
const {createHmac,createHash,timingSafeEqual}=require("node:crypto");
const {createReviewGate}=require("../tools/content-review/gate.cjs");
const hash=x=>createHash("sha256").update(x).digest("hex");
const ORIGIN="https://myfgimscxvczmkhxunij.supabase.co";
const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const DIG=/^[a-f0-9]{64}$/, SHA=/^[a-f0-9]{40}$/;
const paths=new Set(["data_news.json","data_events.json"]);
const flags=Object.freeze({publicationEnabled:false,writeEnabled:false,mergeEnabled:false,deployEnabled:false,requiresHumanReview:true});
const fail=c=>{throw Error(c);};
const exact=(v,ks)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const valid=(r)=>r?.role==="administrator"&&r.aal==="aal2"&&r.active===true&&r.sessionValid===true&&UUID.test(r.userId||"")&&UUID.test(r.sessionId||"");
function createPublicationTransport(c){
 if(!exact(c,["mode","authOrigin","publishableKey","secret","verifySession","prepare","readHead","readCanonicalSnapshot","request","now","canonicalRevision"])||c.mode!=="dev-publication-candidate"||c.authOrigin!==ORIGIN||!/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(c.publishableKey||"")||!DIG.test(c.secret||"")||!SHA.test(c.canonicalRevision||"")||![c.verifySession,c.prepare,c.readHead,c.readCanonicalSnapshot,c.request,c.now].every(f=>typeof f==="function"))fail("DEV_PUBLICATION_CONFIGURATION_REQUIRED");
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
   try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>(op==="inspect"?1600000:8192)){void reader.cancel().catch(()=>{});fail("PUBLICATION_STORE_UNCONFIRMED");}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{reader.releaseLock();}
   json=JSON.parse(raw);
  }catch{fail("PUBLICATION_STORE_UNCONFIRMED");}
  await check(b,a);
  if(exact(json,["status"])&&["forbidden","conflict","not_found","stale","invalid"].includes(json.status))fail(json.status.toUpperCase());
  if(op==="inspect"){if(json?.status!=="inspected"||json.digest!==p.digest)fail("PUBLICATION_STORE_UNCONFIRMED");return json;}
  if(!exact(json,["status","digest"])||json.status!==expected||json.digest!==p.digest)fail("PUBLICATION_STORE_UNCONFIRMED");
  return {digest:json.digest,state:json.status,...flags};
 }
 function validRequest(r){return exact(r,["id","expectedVersion","expectedContentDigest"])&&UUID.test(r.id||"")&&Number.isInteger(r.expectedVersion)&&r.expectedVersion>=1&&r.expectedVersion<=20&&DIG.test(r.expectedContentDigest||"");}
 async function prepared(b,a,r){
  // The trusted pilot performs initial and final fresh head checks. Independently verify again below.
  const p=await config.prepare({bearer:b,request:{...r}});
  if(!p||p.kind!=="lcm-pilot-review-proposal-v1"||p.synthetic!==true||Object.entries(flags).some(([k,v])=>p[k]!==v)||!DIG.test(p.proposalDigest||"")||!DIG.test(p.reviewPlanDigest||"")||p.draftId!==r.id||p.version!==r.expectedVersion||p.contentDigest!==r.expectedContentDigest||!paths.has(p.path)||p.canonicalRevision!==config.canonicalRevision||!SHA.test(p.historicalRevision||"")||!DIG.test(p.historicalDigest||"")||!Array.isArray(p.changes)||p.changes.length<1||p.changes.length>20||p.changes.some(c=>!exact(c,["index","operation","fields"])||!Number.isInteger(c.index)||c.index<0||!["append","update"].includes(c.operation)||!Array.isArray(c.fields)||c.fields.length<1||c.fields.some(f=>typeof f!=="string")))fail("INVALID_PROPOSAL");
  await check(b,a);await head();await check(b,a);
  return p;
 }
 async function prepareProposal(input){
  if(!exact(input,["bearer","request"])||!validRequest(input.request))fail("INVALID_REQUEST");
  const a=await auth(input.bearer),p=await prepared(input.bearer,a,input.request);
  return {draftId:p.draftId,version:p.version,contentDigest:p.contentDigest,path:p.path,canonicalRevision:p.canonicalRevision,proposalDigest:p.proposalDigest,reviewPlanDigest:p.reviewPlanDigest,changes:p.changes,...flags};
 }
 async function submit(input){
  if(!exact(input,["bearer","request","approvedDigest"])||!DIG.test(input.approvedDigest||"")||!validRequest(input.request))fail("INVALID_REQUEST");
  const {bearer:b,request:r,approvedDigest}=input,a=await auth(b);
  const p=await prepared(b,a,r);
  if(p.proposalDigest!==approvedDigest)fail("INVALID_PROPOSAL");
  return rpc(b,a,"submit",{digest:p.proposalDigest,planDigest:p.reviewPlanDigest,draftId:p.draftId,version:p.version,contentDigest:p.contentDigest,path:p.path,historicalRevision:p.historicalRevision,historicalDigest:p.historicalDigest},"submitted");
 }
 // Verified inspection: the canonical gate is rerun for the reviewer, not trusted browser data.
 async function inspection(b,a,pd){
  const r=await rpc(b,a,"inspect",{digest:pd},"inspected");
  const states=["submitted","approved","rejected","simulation_pending","simulation_complete","reconciliation_required"];
  if(!exact(r,["status","digest","planDigest","contentDigest","path","baseSha","version","state","own","eligible","content","history"])||!DIG.test(r.planDigest||"")||!DIG.test(r.contentDigest||"")||r.baseSha!==config.canonicalRevision||!paths.has(r.path)||!Number.isInteger(r.version)||r.version<1||r.version>20||!states.includes(r.state)||typeof r.own!=="boolean"||typeof r.eligible!=="boolean"||typeof r.content!=="string"||Buffer.byteLength(r.content)>250000||hash(r.content)!==r.contentDigest||!Array.isArray(r.history)||r.history.length<1||r.history.length>10||r.history.some(x=>!exact(x,["operation","at","actorRole"])||!states.includes(x.operation)||!Number.isFinite(Date.parse(x.at))||!["author","reviewer"].includes(x.actorRole))||r.history[0].operation!=="submitted"||r.history.at(-1).operation!==r.state)fail("INVALID_INSPECTION");
  const snap=await config.readCanonicalSnapshot({revision:r.baseSha,path:r.path});
  if(!snap||snap.sha!==r.baseSha)fail("STALE_BASE");
  const baseline=structuredClone(snap);
  const gate=createReviewGate({verifySession:async token=>{await check(token,a);return {...a,role:"administrator",aal:"aal2",active:true,sessionValid:true};},readSnapshot:async path=>{if(path!==r.path)fail("INVALID_INSPECTION");return structuredClone(baseline);}}); // RPC already checked head; independently check again after comparison.
  const plan=await gate.prepare({bearer:b,raw:JSON.stringify({path:r.path,baseSha:r.baseSha,content:r.content})});
  if(plan.digest!==r.planDigest)fail("PLAN_MISMATCH");
  const after=JSON.parse(plan.content);
  const changes=plan.changes.map(x=>({index:x.index,operation:x.operation,fields:x.fields.map(field=>({field,before:baseline.rows[x.index]?.[field]??null,after:after[x.index][field]}))}));
  await check(b,a);await head();await check(b,a);
  return {digest:pd,planDigest:r.planDigest,contentDigest:r.contentDigest,path:r.path,baseSha:r.baseSha,version:r.version,state:r.state,own:r.own,canReview:r.state==="submitted"&&r.eligible&&!r.own,history:r.history,changes,...flags};
 }
 const receipt=(a,v,t)=>createHmac("sha256",config.secret).update(JSON.stringify(["review-inspection-v1",a.userId,a.sessionId,v.digest,v.planDigest,v.contentDigest,v.baseSha,v.version,t])).digest("hex");
 async function inspect(input){
  if(!exact(input,["bearer","proposalDigest"])||!DIG.test(input.proposalDigest||""))fail("INVALID_REQUEST");
  const a=await auth(input.bearer),v=await inspection(input.bearer,a,input.proposalDigest);
  const issued=config.now();if(!Number.isSafeInteger(issued))fail("SERVICE_UNCONFIRMED");
  return {...v,confirmation:v.canReview?{issued,proof:receipt(a,v,issued)}:null};
 }
 async function review(input){
  if(!exact(input,["bearer","proposalDigest","confirmedDigest","confirmedPlanDigest","confirmation","decision"])||!DIG.test(input.proposalDigest||"")||input.confirmedDigest!==input.proposalDigest||!DIG.test(input.confirmedPlanDigest||"")||!exact(input.confirmation,["issued","proof"])||!Number.isSafeInteger(input.confirmation.issued)||!DIG.test(input.confirmation.proof||"")||!["approve","reject"].includes(input.decision))fail("INVALID_REQUEST");
  const a=await auth(input.bearer),now=config.now();
  if(!Number.isSafeInteger(now)||now<input.confirmation.issued||now-input.confirmation.issued>300)fail("INSPECTION_EXPIRED");
  const v=await inspection(input.bearer,a,input.proposalDigest);
  if(!v.canReview||v.planDigest!==input.confirmedPlanDigest||!timingSafeEqual(Buffer.from(input.confirmation.proof,"hex"),Buffer.from(receipt(a,v,input.confirmation.issued),"hex")))fail("REVIEW_NOT_CONFIRMED");
  if(config.now()-input.confirmation.issued>300)fail("INSPECTION_EXPIRED");
  return rpc(input.bearer,a,"review",{digest:v.digest,planDigest:v.planDigest,decision:input.decision},input.decision==="approve"?"approved":"rejected");
 }
 return Object.freeze({prepareProposal,submit,inspect,review});
}
module.exports={createPublicationTransport};
