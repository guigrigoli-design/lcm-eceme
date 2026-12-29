"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const {server}=require("./publication-compose.cjs"),{createPublicationService}=require("./publication-service.cjs");
const source=fs.readFileSync(process.env.LCM_REVIEW_STORE_FIXTURE||path.join(process.env.LCM_PUBLICATION_REFERENCE||"reference","03g9b/dev-drafts/worker-store.cjs"),"utf8");
const mod={exports:{}};new Function("require","module",server(source,"tools/content-review/dev-draft-store.cjs"))(require,mod);
const {createDraftStore}=mod.exports;
const actor={userId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222",role:"administrator",aal:"aal2",active:true,sessionValid:true};
const id="33333333-3333-4333-8333-333333333333",historicalRevision="1".repeat(40),historicalDigest="2".repeat(64),canonicalRevision="3".repeat(40);
const hash=s=>createHash("sha256").update(s).digest("hex"),lang=x=>({pt:x,en:x,es:x}),rows=[{title:lang("Notícia"),desc:lang("Texto"),image:"brasao-lcm.png"}],assets=["brasao-lcm.png"];
const origin="https://myfgimscxvczmkhxunij.supabase.co",key="sb_publishable_SYNTHETIC_ONLY_1234567890";
function fixture(){
 let n=0,reads=0,writes=0,full=0,heads=0,driftAt=Infinity,revoked=false;const after=[...rows,{title:lang("TESTE DEV"),desc:lang("Fictício"),image:assets[0]}],content=JSON.stringify(after);
 const record={status:"found",id,path:"data_news.json",baseRevision:historicalRevision,snapshotDigest:historicalDigest,version:1,contentDigest:hash(content),savedAt:"2026-12-28T00:00:00Z",archived:false,content};
 const verifySession=async()=>{n+=2;return revoked?null:{...actor};}; // exact deployed verifier uses two external requests
 const request=async(url,opt)=>{n++;const q=JSON.parse(JSON.parse(opt.body).p_request);if(url.endsWith("lcm_dev_draft_v1")){assert.equal(q.op,"load");reads++;return Response.json(record);}assert.equal(q.op,"submit");writes++;return Response.json({status:"submitted",digest:q.digest});};
 const store=createDraftStore({mode:"development",authOrigin:origin,publishableKey:key,secret:"a".repeat(64),baseRevision:historicalRevision,snapshotDigest:historicalDigest,verifySession,request,now:()=>1000,prepareEditorial:async({raw})=>{
   full++;const q=JSON.parse(raw);for(let i=0;i<4;i++)await verifySession();return {kind:"institutional-dev-editorial-proposal-v1",repository:"guigrigoli-design/lcm-eceme",repositoryId:1137151282,environment:"development",schema:"three-domains-v1",actorId:actor.userId,baseRevision:historicalRevision,snapshotDigest:historicalDigest,requiresHumanReview:true,writeEnabled:false,deployEnabled:false,path:q.path,digest:"d".repeat(64),proposedData:JSON.parse(q.content)};
 }});
 const service=(loadDraft=store.loadForReview)=>createPublicationService({mode:"dev-publication-candidate",authOrigin:origin,publishableKey:key,secret:"b".repeat(64),verifySession,loadDraft,historicalRevision,historicalDigest,canonicalRevision,request,now:()=>1000,readHead:async()=>{n++;heads++;return heads>=driftAt?"0".repeat(40):canonicalRevision;},readHistoricalSnapshot:async()=>({baseRevision:historicalRevision,snapshotDigest:historicalDigest,rows,assets}),readCanonicalSnapshot:async()=>({sha:canonicalRevision,rows,assets})});
 return {record,store,service,input:{bearer:"test",request:{id,expectedVersion:1,expectedContentDigest:record.contentDigest}},stats:()=>({n,reads,writes,full,heads}),reset:()=>{n=reads=writes=full=heads=0;driftAt=Infinity;},driftAt:k=>{driftAt=k;},revoke:()=>{revoked=true;}};
}
test("review-specific internal read preserves full normal draft load and reduces external calls",async()=>{
 const f=fixture();const legacy=await f.service(f.store.load).prepareProposal(f.input),old=f.stats();assert.equal(old.full,2);
 f.reset();const service=f.service(),next=await service.prepareProposal(f.input),optimized=f.stats();assert.deepEqual(next,legacy);assert.equal(optimized.reads,2);assert.equal(optimized.full,0);assert.equal(optimized.writes,0);assert.equal(optimized.heads,3);
 assert.equal(optimized.n<old.n,true);assert.ok(optimized.n+4<=50,"cold canonical identity/blobs and Access overhead");
 f.reset();const result=await service.submit({...f.input,approvedDigest:next.proposalDigest});assert.equal(result.state,"submitted");assert.equal(result.publicationEnabled,false);assert.equal(f.stats().writes,1);assert.equal(f.stats().heads,4);assert.ok(f.stats().n+4<=50,"submit budget with cold overhead");
 console.log(JSON.stringify({normalLoadPreparation:old,reviewPreparation:optimized,reviewSubmission:f.stats()}));
});
test("review raw reader rejects stale, archived, corrupt and nonpilot drafts",async()=>{
 for(const [patch,err] of [[{baseRevision:"9".repeat(40)},/DRAFT_UNAVAILABLE/],[{archived:true},/DRAFT_STORE_UNCONFIRMED/],[{content:"[]"},/DRAFT_STORE_UNCONFIRMED/],[{path:"data_intro.json"},/MODULE_NOT_IN_PILOT/]]){
  const f=fixture();Object.assign(f.record,patch);await assert.rejects(f.service().prepareProposal(f.input),err);assert.equal(f.stats().writes,0);
 }
});
test("session revocation after source read still prevents proposal and write",async()=>{
 const f=fixture(),service=f.service(async x=>{const row=await f.store.loadForReview(x);f.revoke();return row;});await assert.rejects(service.prepareProposal(f.input),/FORBIDDEN/);assert.equal(f.stats().writes,0);
});
test("valid stored hash cannot bypass canonical editorial schema",async()=>{
 const f=fixture();f.record.content=JSON.stringify([{title:"invalid",desc:"invalid",image:"invalid"}]);f.record.contentDigest=hash(f.record.content);f.input.request.expectedContentDigest=f.record.contentDigest;
 await assert.rejects(f.service().prepareProposal(f.input),/INVALID_CONTENT/);assert.equal(f.stats().writes,0);
});
test("two independent signed reads detect version drift",async()=>{
 const f=fixture(),service=f.service(async x=>{const row=await f.store.loadForReview(x);f.record.version=2;return row;});
 await assert.rejects(service.prepareProposal(f.input),/STALE_DRAFT/);assert.equal(f.stats().reads,2);assert.equal(f.stats().writes,0);
});

test("fresh head drift at each pre-submit boundary prevents database writes",async()=>{for(const k of [1,2,3,4]){const f=fixture(),api=f.service(),p=await api.prepareProposal(f.input);f.reset();f.driftAt(k);await assert.rejects(api.submit({...f.input,approvedDigest:p.proposalDigest}),/STALE_BASE/);assert.equal(f.stats().writes,0);}});
