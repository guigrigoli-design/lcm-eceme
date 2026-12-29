"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{build,id}=require("./publication-composed-fixture.cjs");
const inspect="/api/admin/publication/inspect",review="/api/admin/publication/review";
const response=async r=>{assert.equal(r.status,200);const o=await r.json();assert.equal(o.ok,true);return o.data;};
const reviewBody=v=>({proposalDigest:id,confirmedDigest:id,confirmedPlanDigest:v.planDigest,confirmation:JSON.stringify(v.confirmation),decision:"approve"});
test("actual composed dual gate: inspection, decision, terminal state and drafts preserved",async t=>{
 const f=build();t.after(f.cleanup);
 assert.equal((await response(await f.call("/api/admin/drafts/list"))).drafts.length,0);
 const v=await response(await f.call(inspect,{proposalDigest:id}));assert.equal(v.canReview,true);assert.equal(v.changes[0].fields[0].before.pt,"Notícia anterior");
 const d=await response(await f.call(review,reviewBody(v)));assert.equal(d.state,"approved");assert.equal(d.publicationEnabled,false);
 assert.equal((await response(await f.call(inspect,{proposalDigest:id}))).canReview,false);
 assert.equal(f.simulation().state(),"approved");
 assert.equal((await f.call("/api/admin/submit")).status,404);assert.equal((await f.call("/api/admin/publication/publish")).status,404);
 assert.equal(f.rows.size,0);
});
test("no service by default; Access, origin, AAL2, payload and owner gates",async t=>{
 const f=build();t.after(f.cleanup);const {bearer}=require(process.env.LCM_PUBLICATION_REFERENCE+"/03g9c/tests/fixture.cjs");
 const disabled=await f.callDisabled(inspect,{proposalDigest:id});assert.equal(disabled.status,403);assert.equal((await disabled.json()).error,"PUBLICATION_REVIEW_DISABLED");
 for(const headers of [{"Cf-Access-Jwt-Assertion":""},{Origin:"https://example.invalid"},{Authorization:"Bearer "+bearer({aal:"aal1"})}])assert.equal((await f.call(inspect,{proposalDigest:id},headers)).status,403);
 assert.equal((await f.call(inspect,{proposalDigest:id,actor:"injected"})).status,400);
 f.simulation().setOwn(true);const v=await response(await f.call(inspect,{proposalDigest:id}));assert.equal(v.canReview,false);assert.equal(v.confirmation,null);
 assert.equal(f.simulation().calls.filter(x=>x==="review").length,0);
});
test("all composed browser scripts parse; actual mount and invalidation anchors exist",t=>{
 const f=build();t.after(f.cleanup);for(const [p,b] of Object.entries(f.browserAssets))assert.doesNotThrow(()=>new Function(b),p);
 assert.match(f.html,/id="publication-panel"/);assert.match(f.html,/publication-review-ui\.js/);assert.match(f.browserAssets["lcm-admin/admin-editor.js"],/publicationUI\?\.clear/);
});
const preparePath="/api/admin/publication/prepare",submitPath="/api/admin/publication/submit",draftId="33333333-3333-4333-8333-333333333333";
async function seed(f,path="data_news.json"){
 const rows=structuredClone(path==="data_news.json"?f.snapshot.data.news:f.snapshot.data.events);
 rows[0].title.pt="Título sintético para revisão editorial";
 const saved=await response(await f.call("/api/admin/drafts/save",{id:draftId,expectedVersion:"0",raw:f.getRaw(path,rows)}));
 return {id:draftId,expectedVersion:String(saved.version),expectedContentDigest:saved.contentDigest};
}
test("persistent draft -> canonical preparation -> explicit submit -> own inspection; duplicate denied",async t=>{
 const f=build({submission:true});t.after(f.cleanup);
 const q=await seed(f),v=await response(await f.call(preparePath,q));assert.equal(v.version,1);assert.equal(v.path,"data_news.json");assert.equal(f.simulation().proposals.size,0);
 const result=await response(await f.call(submitPath,{...q,approvedDigest:v.proposalDigest}));assert.equal(result.state,"submitted");assert.equal(result.publicationEnabled,false);assert.equal(f.simulation().proposals.size,1);
 const inspected=await response(await f.call(inspect,{proposalDigest:result.digest}));assert.equal(inspected.own,true);assert.equal(inspected.canReview,false);assert.match(JSON.stringify(inspected.changes),/Título sintético/);
 assert.equal((await f.call(submitPath,{...q,approvedDigest:v.proposalDigest})).status,409);assert.equal(f.simulation().proposals.size,1);
});
test("stale or archived draft cannot submit; incorrect digest and MFA denied",async t=>{
 const f=build({submission:true});t.after(f.cleanup);
 const q=await seed(f),v=await response(await f.call(preparePath,q));
 assert.equal((await f.call(submitPath,{...q,approvedDigest:"0".repeat(64)})).status,400);
 assert.equal((await f.call(preparePath,{...q,expectedVersion:"2"})).status,409);
 const {bearer}=require(process.env.LCM_PUBLICATION_REFERENCE+"/03g9c/tests/fixture.cjs");
 assert.equal((await f.call(preparePath,q,{Authorization:"Bearer "+bearer({aal:"aal1"})})).status,403);
 await response(await f.call("/api/admin/drafts/archive",{id:draftId,expectedVersion:"1",expectedArchived:"false",archived:"true"}));
 assert.equal((await f.call(submitPath,{...q,approvedDigest:v.proposalDigest})).status,409);assert.equal(f.simulation().proposals.size,0);
});
test("nonpilot module cannot be prepared",async t=>{
 const f=build({submission:true});t.after(f.cleanup);const changed={...f.snapshot.data.intro,pt:"Texto de teste"};
 const s=await response(await f.call("/api/admin/drafts/save",{id:draftId,expectedVersion:"0",raw:f.getRaw("data_intro.json",changed)}));
 assert.equal((await f.call(preparePath,{id:draftId,expectedVersion:"1",expectedContentDigest:s.contentDigest})).status,400);
 assert.equal(f.simulation().proposals.size,0);
});
