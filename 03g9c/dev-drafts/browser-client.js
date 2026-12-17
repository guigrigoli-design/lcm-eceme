/* DEV-only draft client. The server alone authorizes and stores drafts. No browser persistence. */
(function(factory){
 if(typeof module==="object"&&module.exports)module.exports=factory();else globalThis.LCMDevDraftClient=factory();
})(function(){
 "use strict";
 const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/,SHA=/^[a-f0-9]{40}$/,DIGEST=/^[a-f0-9]{64}$/;
 const fail=c=>{throw Error(c);};
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const hex=async c=>Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(c))),x=>x.toString(16).padStart(2,"0")).join("");
 function create({httpClient,getCenter,getSha,guarded,envelope,paths,baseRevision}){
  const buckets=Object.fromEntries(Object.entries(paths).map(([k,v])=>[v,k]));
  const flags=x=>{if(!x||x.draftOnly!==true||x.writeEnabled!==false||x.deployEnabled!==false||x.requiresHumanReview!==true)fail("INVALID_DRAFT_RESPONSE");return x;};
  const version=v=>Number.isSafeInteger(v)&&v>=1&&v<=20;
  const idOK=v=>typeof v==="string"&&UUID.test(v);
  function meta(r){
   if(!idOK(r?.id)||!Object.hasOwn(buckets,r.path)||!version(r.version)||!SHA.test(r.baseRevision||"")||!DIGEST.test(r.snapshotDigest||"")||!DIGEST.test(r.contentDigest||"")||!Number.isFinite(Date.parse(r.savedAt))||typeof r.archived!=="boolean"||typeof r.stale!=="boolean"||r.stale!==(r.baseRevision!==baseRevision||r.snapshotDigest!==getSha()))fail("INVALID_DRAFT_RESPONSE");
   return Object.fromEntries(["id","path","version","baseRevision","snapshotDigest","contentDigest","savedAt","archived","stale"].map(k=>[k,r[k]]));
  }
  function currentPath(){
   const c=getCenter();if(!c)return null;
   const keys=[...new Set(c.changes().map(d=>d.section.startsWith("ic.")?"ic":d.section))];
   return keys.length===1&&Object.hasOwn(paths,keys[0])?paths[keys[0]]:null;
  }
  async function save({id,expectedVersion}){
   return guarded(async check=>{
    const c=getCenter(),path=currentPath();if(!c||!path)fail("ONE_FILE_REQUIRED");if(!idOK(id)||!Number.isSafeInteger(expectedVersion)||expectedVersion<0||expectedVersion>19)fail("INVALID_REQUEST");
    const before=c.snapshot(),content=JSON.stringify(before[buckets[path]]),digest=await hex(content);check();
    const raw=envelope("institutional-dev-editorial-request-v1",{path,content});
    const r=flags(await httpClient.invoke("draftSave",{id,expectedVersion:String(expectedVersion),raw}));check();
    if(!same(c.snapshot(),before))fail("DRAFT_CHANGED");
    if(["conflict","limit","archived"].includes(r.status))return {status:r.status};
    if(r.status!=="saved"||r.id!==id||r.version!==expectedVersion+1||r.contentDigest!==digest||!Number.isFinite(Date.parse(r.savedAt)))fail("INVALID_DRAFT_RESPONSE");
    return {status:"saved",draft:meta({...r,path,baseRevision,snapshotDigest:getSha(),archived:false,stale:false})};
   });
  }
  async function list(){return guarded(async check=>{
   if(!getCenter())fail("LOAD_REQUIRED");const r=flags(await httpClient.invoke("draftList",{}));check();
   if(r.status!=="listed"||!Array.isArray(r.drafts)||r.drafts.length>20)fail("INVALID_DRAFT_RESPONSE");
   const drafts=r.drafts.map(meta);if(new Set(drafts.map(x=>x.id)).size!==drafts.length)fail("INVALID_DRAFT_RESPONSE");return drafts;
  });}
  async function restore(id){return guarded(async check=>{
   const c=getCenter();if(!c||c.changes().length||!idOK(id))fail("CLEAN_BASE_REQUIRED");
   const before=c.snapshot(),r=flags(await httpClient.invoke("draftLoad",{id}));check();
   if(r.status==="not_found")return {status:"not_found"};
   const d=meta(r);if(d.id!==id||d.archived)fail("INVALID_DRAFT_RESPONSE");
   if(r.status==="stale"&&d.stale)return {status:"stale"};
   if(r.status!=="found"||d.stale||typeof r.content!=="string"||new TextEncoder().encode(r.content).length>250000||await hex(r.content)!==d.contentDigest)fail("INVALID_DRAFT_RESPONSE");
   check();if(!same(c.snapshot(),before)||c.changes().length)fail("DRAFT_CHANGED");
   let value;try{value=JSON.parse(r.content);}catch{fail("INVALID_DRAFT_RESPONSE");}
   const bucket=buckets[d.path];c.restoreValidatedDraft(bucket,value);
   return {status:"found",draft:d,bucket};
  });}
  async function archive(d,archived){return guarded(async check=>{
   if(!getCenter()||typeof archived!=="boolean")fail("LOAD_REQUIRED");const current=meta(d);if(current.archived===archived)fail("INVALID_REQUEST");
   const r=flags(await httpClient.invoke("draftArchive",{id:current.id,expectedVersion:String(current.version),expectedArchived:String(current.archived),archived:String(archived)}));check();
   if(["conflict","limit","not_found"].includes(r.status))return {status:r.status};
   if(r.status!=="changed"||r.id!==current.id||r.version!==current.version||r.archived!==archived)fail("INVALID_DRAFT_RESPONSE");
   return {status:"changed",draft:{...current,archived}};
  });}
  return Object.freeze({save,list,restore,archive,currentPath});
 }
 return Object.freeze({create});
});
