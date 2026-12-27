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
