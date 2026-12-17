"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),{createHmac,createHash}=require("node:crypto");
const {createDraftStore}=require("../dev-drafts/worker-store.cjs");
const actor={userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222",role:"administrator",active:true,sessionValid:true,aal:"aal2"};
const id="33333333-3333-4333-8333-333333333333",base="a".repeat(40),digest="b".repeat(64),secret="c".repeat(64),bearer="synthetic-only";
const content=JSON.stringify({pt:"Synthetic editor test"}),h=createHash("sha256").update(content).digest("hex");
function fixture(over={}){
 const calls=[];let stored=null,archived=false;
 const prepareEditorial=async ({raw})=>{const q=JSON.parse(raw);return {kind:"institutional-dev-editorial-proposal-v1",repository:"guigrigoli-design/lcm-eceme",repositoryId:1137151282,environment:"development",schema:"three-domains-v1",actorId:actor.userId,baseRevision:base,snapshotDigest:digest,requiresHumanReview:true,writeEnabled:false,deployEnabled:false,path:q.path,digest:"d".repeat(64),proposedData:JSON.parse(q.content)}};
 const cfg={mode:"development",authOrigin:"https://myfgimscxvczmkhxunij.supabase.co",publishableKey:"sb_publishable_synthetic",secret,baseRevision:base,snapshotDigest:digest,verifySession:async()=>actor,prepareEditorial,now:()=>1700000000,request:async(url,opt)=>{
   assert.equal(url,"https://myfgimscxvczmkhxunij.supabase.co/rest/v1/rpc/lcm_dev_draft_v1");assert.equal(opt.headers.Authorization,"Bearer "+bearer);assert.equal(opt.redirect,"manual");
   const {p_request,p_proof}=JSON.parse(opt.body);assert.equal(p_proof,createHmac("sha256",secret).update(p_request).digest("hex"));assert(!opt.body.includes(secret));const q=JSON.parse(p_request);calls.push(q);
   assert.equal(q.actor,actor.userId);assert.equal(q.session,actor.sessionId);assert.equal(q.baseRevision,base);assert.equal(q.snapshotDigest,digest);
   let out;
   if(q.op==="save"){assert.equal(q.contentDigest,h);if(stored&&q.expectedVersion!==stored.version)out={status:"conflict"};else{stored={id:q.id,path:q.path,baseRevision:base,snapshotDigest:digest,version:q.expectedVersion+1,contentDigest:h,savedAt:"2026-12-16T00:00:00Z",archived};out={status:"saved",id:q.id,version:stored.version,contentDigest:h,savedAt:stored.savedAt};}}
   if(q.op==="list")out={status:"listed",drafts:stored?[stored]:[]};
   if(q.op==="load")out=stored&&!archived?{status:"found",...stored,content}:{status:"not_found"};
   if(q.op==="archive"){archived=q.archived;stored.archived=archived;out={status:"changed",id:q.id,version:stored.version,archived};}
   return new Response(JSON.stringify(out),{headers:{"Content-Type":"application/json"}});
 },...over};
 return {store:createDraftStore(cfg),calls,cfg};
}
const raw=JSON.stringify({path:"data_intro.json",content});
test("save, recover, version-conflict, archive/restore; publication never enabled",async()=>{
 const {store,calls}=fixture();assert.equal((await store.list({bearer})).drafts.length,0);
 const first=await store.save({bearer,id,expectedVersion:0,raw});assert.equal(first.status,"saved");assert.equal(first.writeEnabled,false);assert.equal(first.deployEnabled,false);assert.equal(first.version,1);
 assert.equal((await store.save({bearer,id,expectedVersion:0,raw})).status,"conflict");
 const loaded=await store.load({bearer,id});assert.equal(loaded.content,content);assert.equal(loaded.stale,false);
 assert.equal((await store.archive({bearer,id,expectedVersion:1,expectedArchived:false,archived:true})).status,"changed");
 assert.equal((await store.load({bearer,id})).status,"not_found");
 await store.archive({bearer,id,expectedVersion:1,expectedArchived:true,archived:false});assert.equal((await store.load({bearer,id})).content,content);
 assert.deepEqual(calls.map(x=>x.op),["list","save","save","load","archive","load","archive","load"]);
});
test("inactive, non-admin, AAL1, changed session, invalid proposal cannot reach DB",async()=>{
 for(const patch of [{active:false},{role:"researcher"},{aal:"aal1"},{sessionValid:false}]){
  const f=fixture({verifySession:async()=>({...actor,...patch})});await assert.rejects(f.store.list({bearer}),/FORBIDDEN/);assert.equal(f.calls.length,0);
 }
 let n=0;const changed=fixture({verifySession:async()=>++n===1?actor:{...actor,sessionId:id}});await assert.rejects(changed.store.list({bearer}),/FORBIDDEN/);assert.equal(changed.calls.length,0);
 const bad=fixture({prepareEditorial:async()=>({writeEnabled:true})});await assert.rejects(bad.store.save({bearer,id,expectedVersion:0,raw}),/INVALID_PROPOSAL/);assert.equal(bad.calls.length,0);
});
test("wrong origin, wrong mode, missing secret rejected; no fallback",()=>{
 const {cfg}=fixture();for(const patch of [{mode:"production"},{authOrigin:"https://example.com"},{secret:""},{secret:"x".repeat(64)}])assert.throws(()=>createDraftStore({...cfg,...patch}),/DEV_DRAFT_CONFIG_REQUIRED/);
});
test("load rejects corrupt stored content or malformed result",async()=>{
 const row={status:"found",id,path:"data_intro.json",baseRevision:base,snapshotDigest:digest,contentDigest:h,version:1,savedAt:"2026-12-16T00:00:00Z",archived:false,content:"wrong"};
 const f=fixture({request:async()=>new Response(JSON.stringify(row))});await assert.rejects(f.store.load({bearer,id}),/DRAFT_STORE_UNCONFIRMED/);
});

test("legacy Worker fetch compatibility: no redirects are followed or accepted",async()=>{
 for(const status of [301,302,303,307,308]){
  let attempts=0;
  const f=fixture({request:async(url,opt)=>{
   attempts++;assert.equal(url,"https://myfgimscxvczmkhxunij.supabase.co/rest/v1/rpc/lcm_dev_draft_v1");
   // The older Worker runtime rejects redirect:error before network I/O.
   if(opt.redirect==="error")throw TypeError("Unsupported redirect mode");
   assert.equal(opt.redirect,"manual");
   return new Response(null,{status,headers:{Location:"https://redirect.invalid/"}});
  }});
  await assert.rejects(f.store.list({bearer}),/DRAFT_STORE_UNCONFIRMED/);
  assert.equal(attempts,1);
 }
 const ok=fixture();assert.equal((await ok.store.list({bearer})).status,"listed");
 const redirected=fixture({request:async()=>({status:200,redirected:true,body:Response.json({status:"listed",drafts:[]}).body})});
 await assert.rejects(redirected.store.list({bearer}),/DRAFT_STORE_UNCONFIRMED/);
});
