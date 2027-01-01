"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{createHash,createHmac}=require("node:crypto");
const {createDevObserver}=require("./dev-observer.cjs"),{createReviewGate}=require("../tools/content-review/gate.cjs");
const BASE="bff46ab11c3d136a2aaf4b49c339ffc7ca9f1015",ORIGIN="https://myfgimscxvczmkhxunij.supabase.co",D="a".repeat(64),SECRET="b".repeat(64),NOW=Date.parse("2027-01-01T16:00:00Z")/1000;
const actor={userId:"00000000-0000-4000-8000-000000000001",sessionId:"00000000-0000-4000-8000-000000000002",role:"administrator",active:true,aal:"aal2",sessionValid:true};
const local=p=>JSON.parse(fs.readFileSync(path.resolve(__dirname,"..",p),"utf8"));
const assets=local("scripts/public-assets.json").filter(x=>typeof x==="string"&&/^[a-z0-9_-]+\.png$/.test(x));
const hash=x=>createHash("sha256").update(x).digest("hex");
const input={bearer:"fixture-token",proposalDigest:D};
async function fixture(file="data_news.json",state="submitted",eligible=false){
 const rows=local(file),after=structuredClone(rows);after[0].desc.pt+=" [ensaio de observação 03G.18O]";
 const content=JSON.stringify(after),snap={sha:BASE,rows,assets};
 const gate=createReviewGate({verifySession:async()=>actor,readSnapshot:async()=>snap,readHead:async()=>BASE});
 const plan=await gate.prepare({bearer:input.bearer,raw:JSON.stringify({path:file,baseSha:BASE,content})});
 const history=[{operation:"submitted",at:"2027-01-01T15:00:00Z",actorRole:"author"},...(state==="submitted"?[]:[{operation:state,at:"2027-01-01T15:01:00Z",actorRole:"reviewer"}])];
 const response={status:"inspected",digest:D,planDigest:plan.digest,contentDigest:hash(content),path:file,baseSha:BASE,version:1,state,own:true,eligible,content,history};
 const calls=[];
 const config={mode:"dev-inspection-only-v1",authOrigin:ORIGIN,publishableKey:"sb_publishable_fixture_only_01234567890",secret:SECRET,verifySession:async()=>({...actor}),readHead:async()=>BASE,readCanonicalSnapshot:async()=>structuredClone(snap),request:async(url,options)=>{calls.push({url,options});return Response.json(response);},now:()=>NOW};
 return {config,calls,response,snap};
}
for(const [file,state,current] of [["data_news.json","submitted",true],["data_events.json","approved",false],["data_news.json","approved",true],["data_events.json","rejected",false]])test("minimal observation "+file+" "+state+" "+current,async()=>{
 const f=await fixture(file,state,current),o=createDevObserver(f.config),r=await o.inspect(input);
 assert.deepEqual(Object.keys(o),["inspect"]);assert.equal(r.state,state);assert.equal(r.draftCurrent,current);assert.equal(r.currentApprovedObserved,state==="approved"&&current);assert.equal(r.independentHumanReviewConfirmed,false);for(const k of ["publicationEnabled","writeEnabled","mergeEnabled","deployEnabled","retryAllowed"])assert.equal(r[k],false);for(const k of ["content","confirmation","actor","sessionId","userId","secret"])assert.ok(!Object.hasOwn(r,k));assert.equal(r.changeCount,1);assert.equal(f.calls.length,1);
 const {url,options}=f.calls[0];assert.equal(url,ORIGIN+"/rest/v1/rpc/lcm_dev_publication_v1");assert.equal(options.method,"POST");assert.equal(options.redirect,"manual");const b=JSON.parse(options.body),signed=JSON.parse(b.p_request);assert.equal(signed.op,"inspect");assert.deepEqual(Object.keys(signed).sort(),["actor","baseSha","digest","issuedAt","kind","op","session"]);assert.equal(b.p_proof,createHmac("sha256",SECRET).update(b.p_request).digest("hex"));
});
for(const [name,change] of [["wrong origin",c=>c.authOrigin="https://example.invalid"],["wrong mode",c=>c.mode="prod"],["service credential",c=>c.publishableKey="sb_secret_fixture_test"],["invalid HMAC",c=>c.secret="bad"],["unexpected config",c=>c.release=true],["missing transport",c=>delete c.request]])test("config rejects "+name,async()=>{const f=await fixture();change(f.config);assert.throws(()=>createDevObserver(f.config),/DEV_INSPECTION_CONFIGURATION_REQUIRED/);});
for(const [name,change] of [["operation injection",r=>r.op="submit"],["target injection",r=>r.url="https://example.invalid"],["wrong digest",r=>r.proposalDigest="bad"],["empty bearer",r=>r.bearer=""],["header injection",r=>r.bearer="abc\r\nfoo"]])test("request rejects "+name,async()=>{const f=await fixture(),req={...input};change(req);await assert.rejects(createDevObserver(f.config).inspect(req),/INVALID_REQUEST/);assert.equal(f.calls.length,0);});
for(const [name,change] of [["AAL1",a=>a.aal="aal1"],["inactive",a=>a.active=false],["researcher",a=>a.role="researcher"],["revoked session",a=>a.sessionValid=false],["missing verified user",a=>a.userId=null]])test("authorization rejects "+name,async()=>{const f=await fixture();f.config.verifySession=async()=>{const a={...actor};change(a);return a;};await assert.rejects(createDevObserver(f.config).inspect(input),/FORBIDDEN/);assert.equal(f.calls.length,0);});
test("session changed after response discarded",async()=>{const f=await fixture();let n=0;f.config.verifySession=async()=>({...actor,sessionId:++n>=4?"00000000-0000-4000-8000-000000000003":actor.sessionId});await assert.rejects(createDevObserver(f.config).inspect(input),/FORBIDDEN/);assert.equal(f.calls.length,1);});
test("stale head before RPC blocked",async()=>{const f=await fixture();f.config.readHead=async()=>"0".repeat(40);await assert.rejects(createDevObserver(f.config).inspect(input),/STALE_BASE/);assert.equal(f.calls.length,0);});
test("stale head after RPC blocked",async()=>{const f=await fixture();let n=0;f.config.readHead=async()=>++n===1?BASE:"0".repeat(40);await assert.rejects(createDevObserver(f.config).inspect(input),/STALE_BASE/);assert.equal(f.calls.length,1);});
for(const [name,change,err] of [
 ["wrong proposal",r=>r.digest="c".repeat(64),/INVALID_INSPECTION/],["wrong plan",r=>r.planDigest="c".repeat(64),/PLAN_MISMATCH/],["tampered content",r=>r.content+=" ",/INVALID_INSPECTION/],
 ["wrong module",r=>r.path="data_publications.json",/INVALID_INSPECTION/],["wrong base",r=>r.baseSha="0".repeat(40),/INVALID_INSPECTION/],["unsupported state",r=>r.state="simulation_complete",/INVALID_INSPECTION/],["invalid version",r=>r.version=0,/INVALID_INSPECTION/],
 ["inconsistent history",r=>r.history[0].actorRole="reviewer",/HISTORY_MISMATCH/],["future history",r=>r.history[0].at="2030-01-01T00:00:00Z",/HISTORY_MISMATCH/],["extra response field",r=>r.confirmation="bad",/INVALID_INSPECTION/],
 ["ineligible flag malformed",r=>r.eligible="true",/INVALID_INSPECTION/]
])test("response rejects "+name,async()=>{const f=await fixture();change(f.response);await assert.rejects(createDevObserver(f.config).inspect(input),err);assert.equal(f.calls.length,1);});
test("approved state cannot fabricate second history event",async()=>{const f=await fixture("data_news.json","approved",true);f.response.history[1].actorRole="author";await assert.rejects(createDevObserver(f.config).inspect(input),/HISTORY_MISMATCH/);});
for(const [name,make] of [["timeout",async()=>{throw Error("timeout") }],["HTTP 503",async()=>new Response("unavailable",{status:503})],["redirect",async()=>Response.redirect("https://example.invalid")],["bad JSON",async()=>new Response("{",{headers:{"Content-Type":"application/json"}})],["wrong content type",async()=>new Response("{}",{headers:{"Content-Type":"text/html"}})],["oversize",async()=>new Response("x".repeat(1600001),{headers:{"Content-Type":"application/json"}})]])test("transport failure without replay "+name,async()=>{const f=await fixture();let n=0;f.config.request=async()=>{n++;return make();};await assert.rejects(createDevObserver(f.config).inspect(input),/OBSERVATION_UNCONFIRMED/);assert.equal(n,1);});
test("forbidden RPC status surfaced without retry",async()=>{const f=await fixture();let n=0;f.config.request=async()=>{n++;return Response.json({status:"forbidden"});};await assert.rejects(createDevObserver(f.config).inspect(input),/FORBIDDEN/);assert.equal(n,1);});
test("canonical snapshot mismatch blocked",async()=>{const f=await fixture();f.config.readCanonicalSnapshot=async()=>({...f.snap,sha:"0".repeat(40)});await assert.rejects(createDevObserver(f.config).inspect(input),/STALE_BASE/);});
