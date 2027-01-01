"use strict";
// DEV persistence adapter candidate. No direct DB role, no service-role key, no publish route.
// The caller must use the existing Access + Supabase authorization/prepare pipeline.
const {createHash,createHmac}=require("node:crypto");
const AUTH="https://fskzxgkvblyltxkkjmqs.supabase.co";
const PROJECT=1137151282,REPO="guigrigoli-design/lcm-eceme";
const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/,SHA=/^[a-f0-9]{40}$/,DIGEST=/^[a-f0-9]{64}$/;
const paths=new Set(["data_intro.json","data_news.json","data_events.json","data_domains.json","data_researchers.json","data_coordinators.json","data_emeriti.json","data_publications.json","data_theses.json","data_ic.json"]);
const hash=x=>createHash("sha256").update(x).digest("hex");
const fail=x=>{throw Error(x);};
const exact=(x,ks)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const eq=(a,b)=>a.userId===b.userId&&a.sessionId===b.sessionId;
const flag={draftOnly:true,writeEnabled:false,deployEnabled:false,requiresHumanReview:true};
function validActor(a){return a?.role==="administrator"&&a.active===true&&a.sessionValid===true&&a.aal==="aal2"&&UUID.test(a.userId||"")&&UUID.test(a.sessionId||"");}
function createDraftStore(cfg){
 if(!exact(cfg,["mode","authOrigin","publishableKey","secret","baseRevision","snapshotDigest","verifySession","prepareEditorial","request","now"])||cfg.mode!=="production-candidate"||cfg.authOrigin!==AUTH||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(cfg.publishableKey||"")||!DIGEST.test(cfg.secret||"")||!SHA.test(cfg.baseRevision||"")||!DIGEST.test(cfg.snapshotDigest||"")||![cfg.verifySession,cfg.prepareEditorial,cfg.request,cfg.now].every(x=>typeof x==="function"))fail("DEV_DRAFT_CONFIG_REQUIRED");
 async function actor(bearer){if(typeof bearer!=="string"||bearer.length>16384||!bearer)fail("FORBIDDEN");const a=await cfg.verifySession(bearer);if(!validActor(a))fail("FORBIDDEN");return a;}
 async function recheck(b,a){if(!eq(a,await actor(b)))fail("FORBIDDEN");}
 function envelope(path,content){return JSON.stringify({kind:"institutional-prod-editorial-request-v1",repository:REPO,repositoryId:PROJECT,environment:"production-candidate",schema:"three-domains-v1",baseRevision:cfg.baseRevision,snapshotDigest:cfg.snapshotDigest,path,content});}
 async function validate(b,a,raw){
  if(typeof raw!=="string"||Buffer.byteLength(raw)>262144)fail("INVALID_ENVELOPE");
  const p=await cfg.prepareEditorial({bearer:b,raw});
  if(p?.kind!=="institutional-prod-editorial-proposal-v1"||p.repository!==REPO||p.repositoryId!==PROJECT||p.environment!=="production-candidate"||p.schema!=="three-domains-v1"||p.actorId!==a.userId||p.baseRevision!==cfg.baseRevision||p.snapshotDigest!==cfg.snapshotDigest||p.requiresHumanReview!==true||p.writeEnabled!==false||p.deployEnabled!==false||!paths.has(p.path)||!DIGEST.test(p.digest||""))fail("INVALID_PROPOSAL");
  const c=JSON.stringify(p.proposedData);if(typeof c!=="string"||Buffer.byteLength(c)>250000)fail("INVALID_CONTENT");
  await recheck(b,a);return {path:p.path,content:c,contentDigest:hash(c)};
 }
 async function rpc(b,a,op,extra={}){
  await recheck(b,a);
  const issuedAt=cfg.now();if(!Number.isSafeInteger(issuedAt))fail("SERVICE_UNCONFIRMED");
  const signed=JSON.stringify({kind:"lcm-prod-draft-v1",actor:a.userId,session:a.sessionId,issuedAt,op,baseRevision:cfg.baseRevision,snapshotDigest:cfg.snapshotDigest,...extra});
  if(Buffer.byteLength(signed)>300000)fail("INVALID_ENVELOPE");
  const proof=createHmac("sha256",cfg.secret).update(signed).digest("hex");
  // Workers before compatibility date 2026-12-22 reject redirect:"error" before sending.
  // Manual never follows; the exact HTTP 200 check below rejects every redirect.
  let r;try{r=await cfg.request(AUTH+"/rest/v1/rpc/lcm_prod_draft_v1",{method:"POST",redirect:"manual",cache:"no-store",headers:{apikey:cfg.publishableKey,Authorization:"Bearer "+b,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({p_request:signed,p_proof:proof}),signal:AbortSignal.timeout(8000)});}catch{fail("DRAFT_STORE_UNCONFIRMED");}
  if(r?.status!==200||r.redirected||!r.body)fail("DRAFT_STORE_UNCONFIRMED");
  const reader=r.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let raw="",n=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>600000){void reader.cancel().catch(()=>{});fail("DRAFT_STORE_UNCONFIRMED");}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{reader.releaseLock();}
  let x;try{x=JSON.parse(raw);}catch{fail("DRAFT_STORE_UNCONFIRMED");}
  if(x?.status==="forbidden")fail("FORBIDDEN");await recheck(b,a);return x;
 }
 const metaKeys=["id","path","baseRevision","snapshotDigest","version","contentDigest","savedAt","archived"];
 function meta(x){
  const m=Object.fromEntries(metaKeys.map(k=>[k,x?.[k]]));
  if(!UUID.test(m.id||"")||!paths.has(m.path)||!SHA.test(m.baseRevision||"")||!DIGEST.test(m.snapshotDigest||"")||!Number.isInteger(m.version)||m.version<1||m.version>20||!DIGEST.test(m.contentDigest||"")||!Number.isFinite(Date.parse(m.savedAt))||typeof m.archived!=="boolean")fail("DRAFT_STORE_UNCONFIRMED");
  return {...m,stale:m.baseRevision!==cfg.baseRevision||m.snapshotDigest!==cfg.snapshotDigest};
 }
 async function save({bearer,id,expectedVersion,raw}={}){
  const a=await actor(bearer);if(!UUID.test(id||"")||!Number.isSafeInteger(expectedVersion)||expectedVersion<0||expectedVersion>19)fail("INVALID_ENVELOPE");
  const v=await validate(bearer,a,raw),r=await rpc(bearer,a,"save",{id,expectedVersion,...v});
  if(["conflict","limit","archived"].includes(r?.status))return {...flag,status:r.status};
  if(r?.status!=="saved"||r.id!==id||r.version!==expectedVersion+1||r.contentDigest!==v.contentDigest||!Number.isFinite(Date.parse(r.savedAt)))fail("DRAFT_STORE_UNCONFIRMED");
  return {...flag,status:"saved",id,version:r.version,contentDigest:r.contentDigest,savedAt:r.savedAt};
 }
 async function list({bearer}={}){
  const a=await actor(bearer),r=await rpc(bearer,a,"list");
  if(r?.status!=="listed"||!Array.isArray(r.drafts)||r.drafts.length>100||r.drafts.some(x=>!exact(x,metaKeys)))fail("DRAFT_STORE_UNCONFIRMED");
  return {...flag,status:"listed",drafts:r.drafts.map(meta)};
 }
 async function load({bearer,id}={}){
  const a=await actor(bearer);if(!UUID.test(id||""))fail("INVALID_ENVELOPE");
  const r=await rpc(bearer,a,"load",{id});if(r?.status==="not_found")return {...flag,status:"not_found"};
  if(!exact(r,["status","content",...metaKeys])||r.status!=="found"||r.id!==id||r.archived!==false||typeof r.content!=="string"||Buffer.byteLength(r.content)>250000||hash(r.content)!==r.contentDigest)fail("DRAFT_STORE_UNCONFIRMED");
  const m=meta(r);if(m.stale)return {...flag,status:"stale",...m};
  const v=await validate(bearer,a,envelope(r.path,r.content));if(v.content!==r.content||v.contentDigest!==r.contentDigest||v.path!==r.path)fail("DRAFT_STORE_UNCONFIRMED");
  return {...flag,status:"found",...m,content:r.content};
 }
 async function archive({bearer,id,expectedVersion,expectedArchived,archived}={}){
  const a=await actor(bearer);if(!UUID.test(id||"")||!Number.isInteger(expectedVersion)||expectedVersion<1||expectedVersion>20||typeof archived!=="boolean"||typeof expectedArchived!=="boolean"||archived===expectedArchived)fail("INVALID_ENVELOPE");
  const r=await rpc(bearer,a,"archive",{id,expectedVersion,expectedArchived,archived});if(["conflict","limit","not_found"].includes(r?.status))return {...flag,status:r.status};
  if(r?.status!=="changed"||r.id!==id||r.version!==expectedVersion||r.archived!==archived)fail("DRAFT_STORE_UNCONFIRMED");
  return {...flag,status:"changed",id,version:expectedVersion,archived};
 }
 return Object.freeze({save,list,load,archive});
}
module.exports={createDraftStore};
