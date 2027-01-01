"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs"),{randomUUID}=require("node:crypto"),{build,bearer,accessToken,origin,authOrigin,syntheticJwk}=require("./fixture.cjs"),{TARGET,DEV,API,transform,storage,storageAdapter}=require("../derive-prod.cjs");
const reference=process.env.LCM_DEV_REFERENCE_DIR||path.resolve(__dirname,"../..");
test("candidate SQL and storage adapter are deterministic transpositions; no shared DEV identifiers",()=>{
 for(const [file,derive] of [["storage-candidate.sql",storage],["worker-store.cjs",storageAdapter]]){
  const from=fs.readFileSync(path.join(reference,"03g9b/dev-drafts",file),"utf8"),to=fs.readFileSync(path.join(__dirname,"../prod-drafts",file),"utf8");assert.equal(to,derive(from));
  for(const s of [DEV.origin,DEV.authOrigin,DEV.rpc,DEV.vaultName,DEV.schema,DEV.proofKind,DEV.secretBinding])assert(!to.includes(s),s);
 }
 assert.equal(TARGET.authOrigin,authOrigin);assert.equal(TARGET.origin,origin);
});
test("cross-environment snapshots, issuers, origins and Access audiences fail closed",async t=>{
 const f=build();t.after(f.cleanup);const raw=f.getRaw("data_intro.json",{...f.snapshot.data.intro,pt:"Synthetic production-candidate change"});
 assert.equal(f.snapshot.environment,TARGET.mode);assert.equal(f.snapshot.kind,"institutional-prod-prepared-snapshot-v1");
 for(const other of [raw.replace("institutional-prod-","institutional-dev-"),raw.replace(TARGET.mode,DEV.mode)]){
  assert.equal((await f.call("/api/admin/prepare",{raw:other})).status,400);
  assert.equal((await f.call("/api/admin/drafts/save",{raw:other,id:randomUUID(),expectedVersion:"0"})).status,400);
 }
 assert.equal((await f.call("/api/admin/snapshot",{}, {Authorization:"Bearer "+bearer({iss:DEV.authOrigin+"/auth/v1"})})).status,403);
 assert.equal((await f.call("/api/admin/snapshot",{}, {Origin:DEV.origin})).status,403);
 assert.equal((await f.call("/api/admin/snapshot",{}, {"Cf-Access-Jwt-Assertion":accessToken({aud:["b".repeat(64)]})})).status,403);
 assert.equal(f.rows.size,0);
});
test("runtime rejects wrong host, unknown API and unauthenticated static routes without fetching assets",async t=>{
 const f=build();t.after(f.cleanup);
 const {createWorker}=require(path.join(f.tmp,"tools/dev-worker/runtime.cjs")),worker=createWorker(f.snapshot);
 const old=global.fetch;let assets=0,jwks=0;global.fetch=async(url,opt)=>{assert.equal(url,"https://synthetic.cloudflareaccess.com/cdn-cgi/access/certs");assert.equal(opt.redirect,"manual");jwks++;return Response.json({keys:[syntheticJwk]});};t.after(()=>{global.fetch=old;});
 const env={LCM_PROD_ACCESS_TEAM_ORIGIN:"https://synthetic.cloudflareaccess.com",LCM_PROD_ACCESS_AUDIENCE:"a".repeat(64),LCM_PROD_ACCESS_ALLOWED_EMAIL:"fixture@example.invalid",ASSETS:{fetch:async()=>{assets++;return new Response("synthetic static asset",{headers:{"Content-Type":"text/plain"}});}}};
 const now=Math.floor(Date.now()/1000),auth=accessToken({iat:now-1,nbf:now-1,exp:now+60});
 assert.equal((await worker.fetch(new Request(DEV.origin+"/auth-dev"),env)).status,404);
 assert.equal((await worker.fetch(new Request(origin+"/api/admin/submit",{method:"POST"}),env)).status,404);
 assert.equal((await worker.fetch(new Request(origin+"/auth-dev"),env)).status,403);
 assert.equal((await worker.fetch(new Request(origin+"/auth-dev",{headers:{"Cf-Access-Jwt-Assertion":accessToken({iat:now-1,nbf:now-1,exp:now+60,aud:["b".repeat(64)]})}}),env)).status,403);
 assert.equal(assets,0);
 const r=await worker.fetch(new Request(origin+"/auth-dev",{headers:{"Cf-Access-Jwt-Assertion":auth}}),env);
 assert.equal(r.status,200);assert.equal(await r.text(),"synthetic static asset");assert.equal(r.headers.get("Cache-Control"),"no-store, private");assert.equal(r.headers.get("X-Robots-Tag"),"noindex, nofollow, noarchive");
 assert.equal(assets,1);assert.equal(jwks,1);
 assert.equal(API.length,7);
});
