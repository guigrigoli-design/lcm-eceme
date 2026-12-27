"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{createHmac,createHash}=require("node:crypto");
const {createPublicationTransport}=require("./publication-transport.cjs");
const uid="11111111-1111-4111-8111-111111111111",sid="22222222-2222-4222-8222-222222222222",id="33333333-3333-4333-8333-333333333333";
const digest="a".repeat(64),base="c".repeat(40),secret="d".repeat(64);
const hash=s=>createHash("sha256").update(s).digest("hex");
const lang=t=>({pt:t,en:t,es:t}),before=[{title:lang("Antes"),desc:lang("Texto"),image:"brasao-lcm.png"}],after=[{...before[0],title:lang("Depois")}];
const raw=JSON.stringify(after),content=hash(raw),planDigest=hash(JSON.stringify({path:"data_news.json",baseSha:base,content:JSON.stringify(after,null,2)+"\n"}));
function fixture(){
 const calls=[],actor={userId:uid,sessionId:sid,role:"administrator",active:true,sessionValid:true,aal:"aal2"};
 const proposal={kind:"lcm-pilot-review-proposal-v1",synthetic:true,requiresHumanReview:true,publicationEnabled:false,writeEnabled:false,mergeEnabled:false,deployEnabled:false,proposalDigest:digest,reviewPlanDigest:planDigest,draftId:id,version:1,contentDigest:content,path:"data_news.json",canonicalRevision:base,historicalRevision:"f".repeat(40),historicalDigest:"1".repeat(64),changes:[{index:0,operation:"update",fields:["title"]}]};
 const input={bearer:"fixture-token",request:{id,expectedVersion:1,expectedContentDigest:content},approvedDigest:digest};
 const inspected={status:"inspected",digest,planDigest,contentDigest:content,path:"data_news.json",baseSha:base,version:1,state:"submitted",own:false,eligible:true,content:raw,history:[{operation:"submitted",at:"2026-12-27T12:00:00Z",actorRole:"author"}]};
 const cfg={mode:"dev-publication-candidate",authOrigin:"https://myfgimscxvczmkhxunij.supabase.co",publishableKey:"sb_publishable_SYNTHETIC_TEST_ONLY_000",secret,verifySession:async()=>({...actor}),prepare:async()=>({...proposal}),readHead:async()=>base,readCanonicalSnapshot:async()=>({sha:base,rows:before,assets:["brasao-lcm.png"]}),now:()=>42,canonicalRevision:base,request:async(url,opts)=>{const e=JSON.parse(opts.body),q=JSON.parse(e.p_request);calls.push(q);assert.equal(url,cfg.authOrigin+"/rest/v1/rpc/lcm_dev_publication_v1");assert.equal(opts.redirect,"manual");assert.equal(e.p_proof,createHmac("sha256",secret).update(e.p_request).digest("hex"));assert.equal(q.actor,uid);assert.equal(q.session,actor.sessionId);if(q.op==="inspect")return new Response(JSON.stringify(inspected));const status=q.op==="submit"?"submitted":q.decision==="approve"?"approved":"rejected";return new Response(JSON.stringify({status,digest:q.digest}));}};
 return {calls,actor,proposal,input,cfg,inspected};
}
test("submission binds verified actor and confirmed exact digest; cannot publish",async()=>{const f=fixture(),api=createPublicationTransport(f.cfg);const r=await api.submit(f.input);assert.equal(r.state,"submitted");assert.equal(r.publicationEnabled,false);assert.equal(f.calls.length,1);assert.deepEqual(Object.keys(api).sort(),["inspect","prepareProposal","review","submit"]);});
test("explicit review is digest bound; DB determines authorization",async()=>{const f=fixture(),api=createPublicationTransport(f.cfg);const v=await api.inspect({bearer:"token",proposalDigest:digest});assert.equal(v.changes[0].fields[0].after.pt,"Depois");assert.equal((await api.review({...reviewInput(v),decision:"reject"})).state,"rejected");assert.deepEqual(f.calls.map(x=>x.op),["inspect","inspect","review"]);});
for(const [name,change,err] of [
 ["MFA missing",f=>f.actor.aal="aal1",/FORBIDDEN/],
 ["inactive",f=>f.actor.active=false,/FORBIDDEN/],
 ["session revoked",f=>f.actor.sessionValid=false,/FORBIDDEN/],
 ["role researcher",f=>f.actor.role="researcher",/FORBIDDEN/],
 ["wrong digest",f=>f.input.approvedDigest="0".repeat(64),/INVALID_PROPOSAL/],
 ["actor injection",f=>f.input.request.actorId=uid,/INVALID_REQUEST/],
 ["wrong content",f=>f.proposal.contentDigest="0".repeat(64),/INVALID_PROPOSAL/],
 ["other module",f=>f.proposal.path="data_publications.json",/INVALID_PROPOSAL/],
 ["stale head",f=>f.cfg.readHead=async()=>"0".repeat(40),/STALE_BASE/],
 ["changed session",f=>{let n=0;f.cfg.verifySession=async()=>({...f.actor,sessionId:++n===1?sid:uid});},/FORBIDDEN/],
 ["publication flag enabled",f=>f.proposal.publicationEnabled=true,/INVALID_PROPOSAL/],
 ["wrong version",f=>f.proposal.version=2,/INVALID_PROPOSAL/]
 ])test(name,async()=>{const f=fixture();change(f);await assert.rejects(createPublicationTransport(f.cfg).submit(f.input),err);assert.equal(f.calls.length,0);});
test("rejects production config",()=>{const f=fixture();f.cfg.authOrigin="https://fskzxgkvblyltxkkjmqs.supabase.co";assert.throws(()=>createPublicationTransport(f.cfg),/CONFIGURATION/);});
for(const [name,response,err] of [
 ["redirect",()=>new Response("",{status:302}),/UNCONFIRMED/],
 ["forbidden",()=>new Response('{"status":"forbidden"}'),/FORBIDDEN/],
 ["conflict",()=>new Response('{"status":"conflict"}'),/CONFLICT/],
 ["unexpected digest",()=>new Response(JSON.stringify({status:"submitted",digest:content})),/UNCONFIRMED/],
 ["unexpected field",()=>new Response(JSON.stringify({status:"submitted",digest,publicationEnabled:true})),/UNCONFIRMED/],
 ["network fault",()=>{throw Error("timeout");},/UNCONFIRMED/]
 ])test(name,async()=>{const f=fixture();let n=0;f.cfg.request=async()=>{n++;return response();};await assert.rejects(createPublicationTransport(f.cfg).submit(f.input),err);assert.equal(n,1);});
test("review rejects unconfirmed digest",async()=>{const f=fixture();await assert.rejects(createPublicationTransport(f.cfg).review({bearer:"token",proposalDigest:digest,confirmedDigest:content,decision:"approve"}),/INVALID_REQUEST/);assert.equal(f.calls.length,0);});

function reviewInput(v){return {bearer:"token",proposalDigest:digest,confirmedDigest:digest,confirmedPlanDigest:v.planDigest,confirmation:v.confirmation,decision:"approve"};}
test("author can inspect, but no review confirmation",async()=>{const f=fixture();f.inspected.own=true;const v=await createPublicationTransport(f.cfg).inspect({bearer:"token",proposalDigest:digest});assert.equal(v.canReview,false);assert.equal(v.confirmation,null);});
test("archived draft inspection is read-only",async()=>{const f=fixture();f.inspected.eligible=false;const v=await createPublicationTransport(f.cfg).inspect({bearer:"token",proposalDigest:digest});assert.equal(v.canReview,false);});
test("terminal inspection is read-only",async()=>{const f=fixture();f.inspected.state="approved";f.inspected.history.push({operation:"approved",at:"2026-12-27T12:01:00Z",actorRole:"reviewer"});const v=await createPublicationTransport(f.cfg).inspect({bearer:"token",proposalDigest:digest});assert.equal(v.canReview,false);});
test("content corruption denied",async()=>{const f=fixture();f.inspected.content="[]";await assert.rejects(createPublicationTransport(f.cfg).inspect({bearer:"token",proposalDigest:digest}),/INVALID_INSPECTION/);});
test("plan tampering denied",async()=>{const f=fixture();f.inspected.planDigest="0".repeat(64);await assert.rejects(createPublicationTransport(f.cfg).inspect({bearer:"token",proposalDigest:digest}),/PLAN_MISMATCH/);});
test("forged review receipt denied",async()=>{const f=fixture(),api=createPublicationTransport(f.cfg);const v=await api.inspect({bearer:"token",proposalDigest:digest});v.confirmation.proof="0".repeat(64);await assert.rejects(api.review(reviewInput(v)),/REVIEW_NOT_CONFIRMED/);assert.equal(f.calls.filter(x=>x.op==="review").length,0);});
test("expired receipt denied",async()=>{const f=fixture();let now=42;f.cfg.now=()=>now;const api=createPublicationTransport(f.cfg),v=await api.inspect({bearer:"token",proposalDigest:digest});now+=301;await assert.rejects(api.review(reviewInput(v)),/INSPECTION_EXPIRED/);});
test("review receipt bound to session",async()=>{const f=fixture(),api=createPublicationTransport(f.cfg),v=await api.inspect({bearer:"token",proposalDigest:digest});f.actor.sessionId=id;await assert.rejects(api.review(reviewInput(v)),/REVIEW_NOT_CONFIRMED/);assert.equal(f.calls.filter(x=>x.op==="review").length,0);});
test("draft became stale before review",async()=>{const f=fixture(),api=createPublicationTransport(f.cfg),v=await api.inspect({bearer:"token",proposalDigest:digest});f.inspected.eligible=false;await assert.rejects(api.review(reviewInput(v)),/REVIEW_NOT_CONFIRMED/);assert.equal(f.calls.filter(x=>x.op==="review").length,0);});

test("prepare returns bounded proposal, no database write",async()=>{const f=fixture();const v=await createPublicationTransport(f.cfg).prepareProposal({bearer:f.input.bearer,request:f.input.request});assert.equal(v.proposalDigest,digest);assert.equal(v.version,1);assert.equal(v.publicationEnabled,false);assert.equal(f.calls.length,0);});
test("reprepare refuses altered proposal after initial confirmation",async()=>{const f=fixture(),api=createPublicationTransport(f.cfg);const v=await api.prepareProposal({bearer:f.input.bearer,request:f.input.request});f.proposal.proposalDigest="0".repeat(64);await assert.rejects(api.submit({...f.input,approvedDigest:v.proposalDigest}),/INVALID_PROPOSAL/);assert.equal(f.calls.length,0);});
