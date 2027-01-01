"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{pathToFileURL}=require("node:url"),{createHmac}=require("node:crypto"),{execFileSync}=require("node:child_process"),{createRequire,isBuiltin}=require("node:module"),vm=require("node:vm");
const {page,mount}=require("./central-compose.cjs");
const root=process.env.LCM_18R_STAGE,qstage=process.env.LCM_18R_Q_STAGE;
assert(root&&qstage&&path.isAbsolute(root)&&path.isAbsolute(qstage),"LOCAL_STAGE_REQUIRED");
const {fixture,bearer,access,D,ORIGIN,ROUTE,NOW,JWKS,USER,SESSION,INSPECT,HEAD}=require(path.join(qstage,"03g18q/fixture-18r.cjs"));
const snapshot=JSON.parse(fs.readFileSync(path.join(root,"private-server/snapshot.json")));
const read=p=>fs.readFileSync(path.join(root,p),"utf8");
const record=JSON.parse(read("local-composition-receipt.json"));
const makeReq=(route,body={},h={},method="POST")=>new Request(ORIGIN+route,{method,headers:{Origin:ORIGIN,Authorization:"Bearer "+bearer(),"Content-Type":"application/json","Cf-Access-Jwt-Assertion":access(),Cookie:"synthetic",...h},...(["GET","HEAD"].includes(method)?{}:{body:JSON.stringify(body),duplex:"half"})});
async function setup(t){
 const f=await fixture();const trace=[];const mockFetch=async(url,o)=>{
  trace.push(String(url));
  if(String(url).endsWith("/rest/v1/rpc/lcm_dev_draft_v1")){
   const b=JSON.parse(o.body),q=JSON.parse(b.p_request);assert.equal(q.op,"list");assert.equal(b.p_proof,createHmac("sha256",f.env.LCM_DEV_DRAFT_HMAC_SECRET).update(b.p_request).digest("hex"));return Response.json({status:"listed",drafts:[]});
  }
  return f.request(url,o);
 };
 t.mock.method(globalThis,"fetch",mockFetch);t.mock.method(Date,"now",()=>NOW*1000);
 const {createWorker}=require(path.join(root,"tools/dev-worker/runtime.cjs"));
 const worker=createWorker(snapshot),env={...f.env,LCM_DEV_SNAPSHOT_DIGEST:snapshot.snapshotDigest,LCM_DEV_PUBLICATION_MODE:"disabled",ASSETS:{fetch:async req=>new Response("synthetic asset "+new URL(req.url).pathname)}};
 return {f,worker,env,trace,call:(route,body,h,method)=>worker.fetch(makeReq(route,body,h,method),env,{synthetic:true})};
}
test("exact Worker entry preserved; test entry dynamically loads full graph without network",async t=>{
 t.mock.method(globalThis,"fetch",()=>assert.fail("network during import"));
 const mod=await import(pathToFileURL(path.join(root,"worker-local-test.mjs")).href);assert.equal(typeof mod.default.fetch,"function");
 assert.equal(read("worker-local-test.mjs").replace(' with {type:"json"}',''),read("worker-dev.mjs"));
});
test("actual assembled Worker observes metadata through signed Access and AAL2 verifier",async t=>{
 const x=await setup(t),r=await x.call(ROUTE,{proposalDigest:D}),v=await r.json();
 assert.equal(r.status,200);assert.equal(v.data.readOnly,true);assert.equal(v.data.publicationEnabled,false);assert.equal(v.data.independentHumanReviewConfirmed,false);assert.equal(v.data.draftCurrent,false);assert.equal(x.trace.length,22);assert.equal(x.trace[0],JWKS);assert.equal(x.trace.filter(p=>p===INSPECT).length,1);assert(!("content" in v.data));
 console.log("COMPLETE_LOCAL_RUNTIME_SUBREQUESTS",x.trace.length);
});
test("legacy snapshot route uses actual original protected handler and same synthetic source",async t=>{
 const x=await setup(t),r=await x.call("/api/admin/snapshot"),v=await r.json();
 assert.equal(r.status,200);assert.equal(v.data.snapshotDigest,snapshot.snapshotDigest);assert.equal(v.data.writeEnabled,false);assert.equal(v.data.deployEnabled,false);assert.deepEqual(v.data.data,snapshot.data);assert(!x.trace.includes(INSPECT));
});
test("legacy draft list remains readable with exact existing signer and no mutation",async t=>{
 const x=await setup(t),r=await x.call("/api/admin/drafts/list"),v=await r.json();assert.equal(r.status,200);assert.equal(v.data.status,"listed");assert.deepEqual(v.data.drafts,[]);assert.equal(v.data.writeEnabled,false);assert.equal(x.trace.filter(p=>p.endsWith("lcm_dev_draft_v1")).length,1);
});
test("legacy publication operation stays disabled under disabled previous binding",async t=>{
 const x=await setup(t),r=await x.call("/api/admin/publication/inspect",{proposalDigest:D});assert.equal(r.status,403);assert(!x.trace.includes(INSPECT));
});
test("observer without explicit activation is not routed or forwarded",async t=>{
 const x=await setup(t);delete x.env.LCM_DEV_OBSERVER_MODE;assert.equal((await x.call(ROUTE,{proposalDigest:D})).status,404);assert.equal(x.trace.length,0);
 const r=await x.call("/api/admin/snapshot");assert.equal(r.status,200);
});
test("invalid Access and cross-origin requests do not reach database",async t=>{
 const x=await setup(t);assert.equal((await x.call(ROUTE,{proposalDigest:D},{"Cf-Access-Jwt-Assertion":""})).status,403);assert.equal((await x.call(ROUTE,{proposalDigest:D},{Origin:"https://cienciasmilitares.org"})).status,403);assert.equal(x.trace.length,0);
});
test("legacy routes and static delegate still apply DEV origin guard",async t=>{
 const x=await setup(t);assert.equal((await x.call("/auth-dev.html",{},{},"GET")).status,200);assert.equal((await x.call("/api/admin/unknown")).status,404);assert.equal((await x.worker.fetch(new Request("https://cienciasmilitares.org"+ROUTE,{method:"POST",body:"{}"}),x.env)).status,404);assert.equal((await x.worker.fetch(new Request("https://cienciasmilitares.org/auth-dev.html"),x.env)).status,404);assert.equal(x.trace.length,0);
});
test("actual runtime fails closed if privileged session invalidated",async t=>{
 const x=await setup(t);x.f.mutate[SESSION]=()=>Response.json(false);assert.equal((await x.call(ROUTE,{proposalDigest:D})).status,403);assert(!x.trace.includes(INSPECT));assert.equal((await x.call("/api/admin/snapshot")).status,403);
});
test("dependency closure uses only staged local modules and allowed node builtins",()=>{
 const seen=new Set(),builtins=new Set();
 function walk(p){if(seen.has(p))return;seen.add(p);assert(p.startsWith(root+path.sep));assert(fs.statSync(p).isFile());if(p.endsWith(".json")){JSON.parse(fs.readFileSync(p));return;}
  const s=fs.readFileSync(p,"utf8");for(const m of s.matchAll(/(?:require\(\s*|\bfrom\s+)["']([^"']+)["']/g)){
   const dep=m[1];if(isBuiltin(dep)){builtins.add(dep);continue;}assert(dep.startsWith("."),"EXTERNAL_PACKAGE "+dep);walk(createRequire(p).resolve(dep));
  }
 }
 walk(path.join(root,"worker-local-test.mjs"));assert(seen.size>=25);assert.deepEqual([...builtins].sort(),["node:crypto","node:util"]);assert(![...seen].some(p=>/fixture|test\.cjs|central-overlay/.test(p)));console.log("NODE_GRAPH",seen.size,[...builtins]);
});
test("stage isolates runtime and snapshot from the Central overlay",()=>{
 assert.equal(record.deployable,false);assert.equal(record.publicAssetBundleComplete,false);
 assert.equal(record.runtimeManifestCount,20);assert.equal(record.serverClosure.length,11);
 assert(record.files.filter(f=>f.path.startsWith("central-overlay/")).every(f=>!/(?:fixture|snapshot\.json|secret|private-runtime)/i.test(f.path)));
 assert(!record.files.some(f=>f.path==="wrangler.toml"||f.path==="wrangler.json"||f.path==="wrangler.dev.json"));assert.deepEqual(record.overlayMissingScripts,["vendor/supabase.js","js/auth-dev-config.js"]);
 assert.equal(read("central-overlay/auth-dev.html").match(/id="observer-read-only-panel" hidden inert/g).length,1);
 assert(read("central-overlay/auth-dev.html").indexOf("observer-browser.js")<read("central-overlay/auth-dev.html").indexOf("institutional-mount.js"));
 for(const f of record.files.filter(f=>/\.(?:cjs|mjs|js)$/.test(f.path)))execFileSync(process.execPath,["--check",path.join(root,f.path)]);
});
test("Central composition rejects changed or repeated anchors",()=>{assert.throws(()=>page("<html></html>"),/ANCHOR_CHANGED/);assert.throws(()=>page(read("central-overlay/auth-dev.html")),/ALREADY_COMPOSED/);assert.throws(()=>mount("no original mount"),/ANCHOR_CHANGED/);});
