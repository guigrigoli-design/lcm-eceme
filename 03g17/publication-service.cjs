"use strict";
// Server adapter for the DEV-only candidate. Caller supplies trusted, session-bound
// draft store and sealed historical / canonical read adapters; no network defaults.
const {createPilot}=require("./pilot.cjs");
const {createPublicationTransport}=require("./publication-transport.cjs");
const fail=c=>{throw Error(c);};
const same=(a,b)=>a.userId===b.userId&&a.sessionId===b.sessionId;
const valid=a=>a?.role==="administrator"&&a.aal==="aal2"&&a.active===true&&a.sessionValid===true;
function createPublicationService({mode,authOrigin,publishableKey,secret,verifySession,loadDraft,readHead,readHistoricalSnapshot,readCanonicalSnapshot,historicalRevision,historicalDigest,canonicalRevision,request,now}={}){
 if(mode!=="dev-publication-candidate"||![verifySession,loadDraft,readHistoricalSnapshot,readCanonicalSnapshot,readHead].every(f=>typeof f==="function"))fail("DEV_PUBLICATION_CONFIGURATION_REQUIRED");
 const policy=Object.freeze({historicalRevision,historicalDigest,canonicalRevision});
 async function prepare({bearer,request:input}){
  const actor=await verifySession(bearer);if(!valid(actor))fail("FORBIDDEN");
  const verify=async token=>{const a=await verifySession(token);if(!valid(a)||!same(actor,a))fail("FORBIDDEN");return a;};
  const pilot=createPilot({mode:"synthetic-rehearsal",policy,verifySession:verify,readHead,readHistoricalSnapshot,readCanonicalSnapshot,
   readDraft:async({id,actorId})=>{
    if(actorId!==actor.userId)fail("FORBIDDEN");await verify(bearer);
    const d=await loadDraft({bearer,id});await verify(bearer);
    if(d?.status!=="found"||d.id!==id||d.stale!==false||d.archived!==false)fail("DRAFT_UNAVAILABLE");
    return {id:d.id,actorId:actor.userId,path:d.path,version:d.version,baseRevision:d.baseRevision,snapshotDigest:d.snapshotDigest,contentDigest:d.contentDigest,content:d.content,archived:d.archived};
   }});
  return pilot.prepare({bearer,request:input});
 }
 return createPublicationTransport({mode,authOrigin,publishableKey,secret,verifySession,prepare,readHead,readCanonicalSnapshot,request,now,canonicalRevision});
}
module.exports={createPublicationService};
