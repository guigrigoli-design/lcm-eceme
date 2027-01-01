"use strict";
// DEV observation candidate only. No default network client, no service-role key,
// no SQL credentials, submit/review/advance methods, or release authorization.
// Trusted server-only adapters must verify authenticated session and canonical head.
const {createHash,createHmac}=require("node:crypto");
const {createReviewGate}=require("../tools/content-review/gate.cjs");
const ORIGIN="https://myfgimscxvczmkhxunij.supabase.co",BASE="bff46ab11c3d136a2aaf4b49c339ffc7ca9f1015";
const RPC=ORIGIN+"/rest/v1/rpc/lcm_dev_publication_v1";
const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/,DIG=/^[a-f0-9]{64}$/;
const paths=new Set(["data_news.json","data_events.json"]);
const exact=(v,ks)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const fail=c=>{throw Object.assign(Error(c),{code:c});};
const hash=s=>createHash("sha256").update(s).digest("hex");
const flags=Object.freeze({readOnly:true,requiresHumanReview:true,independentHumanReviewConfirmed:false,publicationEnabled:false,writeEnabled:false,mergeEnabled:false,deployEnabled:false,retryAllowed:false});
const configKeys=["mode","authOrigin","publishableKey","secret","verifySession","readHead","readCanonicalSnapshot","request","now"];
function createDevObserver(c){
 if(!exact(c,configKeys)||c.mode!=="dev-inspection-only-v1"||c.authOrigin!==ORIGIN||typeof c.publishableKey!=="string"||!/^sb_publishable_[a-zA-Z0-9_-]{20,}$/.test(c.publishableKey)||typeof c.secret!=="string"||!DIG.test(c.secret)||![c.verifySession,c.readHead,c.readCanonicalSnapshot,c.request,c.now].every(x=>typeof x==="function"))fail("DEV_INSPECTION_CONFIGURATION_REQUIRED");
 const cfg=Object.freeze({...c});
 async function auth(b){
  let a;try{a=await cfg.verifySession(b);}catch{fail("FORBIDDEN");}
  if(a?.role!=="administrator"||a.aal!=="aal2"||a.active!==true||a.sessionValid!==true||typeof a.userId!=="string"||!UUID.test(a.userId)||typeof a.sessionId!=="string"||!UUID.test(a.sessionId))fail("FORBIDDEN");
  return {userId:a.userId,sessionId:a.sessionId};
 }
 async function check(b,a){const n=await auth(b);if(n.userId!==a.userId||n.sessionId!==a.sessionId)fail("FORBIDDEN");}
 async function head(){let h;try{h=await cfg.readHead();}catch{fail("CANONICAL_UNCONFIRMED");}if(h!==BASE)fail("STALE_BASE");}
 function now(){const t=cfg.now();if(!Number.isSafeInteger(t)||t<=0)fail("CLOCK_INVALID");return t;}
 async function rpc(b,a,d){
  await check(b,a);await head();await check(b,a);
  // No operation selector or destination supplied by caller.
  const signed=JSON.stringify({kind:"lcm-dev-publication-v1",actor:a.userId,session:a.sessionId,issuedAt:now(),op:"inspect",baseSha:BASE,digest:d});
  const proof=createHmac("sha256",cfg.secret).update(signed).digest("hex");
  let r;try{r=await cfg.request(RPC,{method:"POST",redirect:"manual",cache:"no-store",headers:{apikey:cfg.publishableKey,Authorization:"Bearer "+b,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({p_request:signed,p_proof:proof}),signal:AbortSignal.timeout(8000)});}catch{fail("OBSERVATION_UNCONFIRMED");}
  if(r?.status!==200||r.redirected||!r.body||!/^application\/json(?:;|$)/i.test(r.headers?.get("content-type")||""))fail("OBSERVATION_UNCONFIRMED");
  let data;
  try{
   const reader=r.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let raw="",n=0;
   try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>1600000){void reader.cancel().catch(()=>{});fail("OBSERVATION_UNCONFIRMED");}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{reader.releaseLock();}
   data=JSON.parse(raw);
  }catch{fail("OBSERVATION_UNCONFIRMED");}
  await check(b,a);
  if(exact(data,["status"])&&["forbidden","conflict","not_found","stale","invalid"].includes(data.status))fail(data.status.toUpperCase());
  return data;
 }
 function history(r){
  // This observer intentionally supports only the three actual observed DEV states.
  const want=[{operation:"submitted",actorRole:"author"},...(r.state==="submitted"?[]:[{operation:r.state,actorRole:"reviewer"}])];
  if(!Array.isArray(r.history)||r.history.length!==want.length)fail("HISTORY_MISMATCH");
  let prev=0;const upper=(now()+60)*1000;
  for(let i=0;i<want.length;i++){
   const e=r.history[i];if(!exact(e,["operation","at","actorRole"])||e.operation!==want[i].operation||e.actorRole!==want[i].actorRole||typeof e.at!=="string")fail("HISTORY_MISMATCH");
   const t=Date.parse(e.at);if(!Number.isFinite(t)||t<prev||t>upper)fail("HISTORY_MISMATCH");prev=t;
  }
 }
 async function inspect(input){
  if(!exact(input,["bearer","proposalDigest"])||typeof input.bearer!=="string"||!input.bearer||input.bearer.length>16384||/[\s\x00-\x1f\x7f]/.test(input.bearer)||typeof input.proposalDigest!=="string"||!DIG.test(input.proposalDigest))fail("INVALID_REQUEST");
  const {bearer:b,proposalDigest:d}=input,a=await auth(b);
  const r=await rpc(b,a,d);
  const keys=["status","digest","planDigest","contentDigest","path","baseSha","version","state","own","eligible","content","history"];
  if(!exact(r,keys)||r.status!=="inspected"||r.digest!==d||typeof r.planDigest!=="string"||!DIG.test(r.planDigest)||typeof r.contentDigest!=="string"||!DIG.test(r.contentDigest)||r.baseSha!==BASE||!paths.has(r.path)||!Number.isSafeInteger(r.version)||r.version<1||r.version>20||!["submitted","approved","rejected"].includes(r.state)||typeof r.own!=="boolean"||typeof r.eligible!=="boolean"||typeof r.content!=="string"||Buffer.byteLength(r.content)>250000||hash(r.content)!==r.contentDigest)fail("INVALID_INSPECTION");
  history(r);
  let snap;try{snap=await cfg.readCanonicalSnapshot({revision:BASE,path:r.path});}catch{fail("CANONICAL_UNCONFIRMED");}
  if(!snap||snap.sha!==BASE||!Array.isArray(snap.rows)||!Array.isArray(snap.assets))fail("STALE_BASE");
  const baseline=structuredClone(snap);
  const gate=createReviewGate({verifySession:async token=>{await check(token,a);return {...a,role:"administrator",aal:"aal2",active:true,sessionValid:true};},readSnapshot:async p=>{if(p!==r.path)fail("INVALID_INSPECTION");return structuredClone(baseline);},readHead:async()=>{await head();return BASE;}});
  const plan=await gate.prepare({bearer:b,raw:JSON.stringify({path:r.path,baseSha:BASE,content:r.content})});
  if(plan.digest!==r.planDigest)fail("PLAN_MISMATCH");
  await check(b,a);await head();await check(b,a);
  // Metadata-only: neither user/session identifiers, raw content, nor the HMAC
  // confirmation for review are returned. The DEV state cannot authorize release.
  return Object.freeze({kind:"lcm-dev-observation-v1",proposalDigest:d,planDigest:r.planDigest,contentDigest:r.contentDigest,path:r.path,baseSha:BASE,version:r.version,state:r.state,own:r.own,draftCurrent:r.eligible,currentApprovedObserved:r.eligible&&r.state==="approved",historyLength:r.history.length,changeCount:plan.changes.length,...flags});
 }
 return Object.freeze({inspect});
}
module.exports={createDevObserver};
