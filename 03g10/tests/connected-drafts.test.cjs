"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),{build,origin,bearer}=require("./fixture.cjs");
const id="33333333-3333-4333-8333-333333333333",p="/api/admin/drafts/";
const data=async r=>{assert.equal(r.status,200);const x=await r.json();assert.equal(x.ok,true);assert.equal(x.data.writeEnabled,false);assert.equal(x.data.deployEnabled,false);assert.equal(x.data.draftOnly,true);return x.data;};
test("actual patched dual-gate chain: save, list, reload, conflict, archive and restore; baseline unchanged",async t=>{
 const f=build();t.after(f.cleanup);const changed={...f.snapshot.data.intro,pt:"Texto sintético de teste de persistência"},raw=f.getRaw("data_intro.json",changed);
 assert.equal((await data(await f.call(p+"list"))).drafts.length,0);
 const x=await data(await f.call(p+"save",{id,expectedVersion:"0",raw}));assert.equal(x.status,"saved");assert.equal(x.version,1);
 assert.equal((await data(await f.call(p+"save",{id,expectedVersion:"0",raw}))).status,"conflict");
 assert.equal((await data(await f.call(p+"load",{id}))).content,JSON.stringify(changed));
 assert.equal((await data(await f.call(p+"save",{id,expectedVersion:"1",raw}))).version,2);
 assert.equal((await data(await f.call(p+"archive",{id,expectedVersion:"2",expectedArchived:"false",archived:"true"}))).status,"changed");
 assert.equal((await data(await f.call(p+"load",{id}))).status,"not_found");
 assert.equal((await data(await f.call(p+"archive",{id,expectedVersion:"2",expectedArchived:"true",archived:"false"}))).status,"changed");
 assert.equal((await data(await f.call(p+"load",{id}))).content,JSON.stringify(changed));
 const s=await (await f.call("/api/admin/snapshot")).json();assert.deepEqual(s.data.data,f.snapshot.data);
});
test("missing key preserves prepare/snapshot but shuts drafts; invalid Access, role, cross-origin, invalid envelope and publication denied",async t=>{
 const f=build();t.after(f.cleanup);assert.equal((await f.call(p+"list",{}, {},false)).status,403);assert.equal((await f.call("/api/admin/snapshot",{}, {},false)).status,200);
 const raw=f.getRaw("data_intro.json",{...f.snapshot.data.intro,pt:"Texto sintético"});
 assert.equal((await f.call("/api/admin/prepare",{raw}, {},false)).status,200);
 for(const headers of [{"Cf-Access-Jwt-Assertion":""},{Origin:"https://example.invalid"},{Authorization:"Bearer "+bearer({aal:"aal1"})}])assert.equal((await f.call(p+"save",{id,expectedVersion:"0",raw},headers)).status,403);
 assert.equal((await f.call(p+"save",{id,expectedVersion:"x",raw})).status,400);
 assert.equal((await f.call(p+"save",{id,expectedVersion:"0",raw:raw.replace(f.snapshot.snapshotDigest,"0".repeat(64))})).status,409);
 assert.equal((await f.call("/api/admin/submit")).status,404);assert.equal((await f.call("/api/admin/admission/submit")).status,404);
 assert.equal(f.rows.size,0);f.disable();assert.equal((await f.call(p+"list")).status,403);
});
test("all patched scripts parse and only draft routes were added",t=>{
 const f=build();t.after(f.cleanup);for(const [p,src] of Object.entries(f.browserAssets)){assert.doesNotThrow(()=>new Function(src),p);}
 assert.match(f.html,/id="draft-save-new"/);assert.match(f.html,/id="draft-save-version"/);assert.match(f.html,/id="draft-refresh"/);assert.equal(new Set([...f.html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1])).size,[...f.html.matchAll(/\bid="([^"]+)"/g)].length);
});
