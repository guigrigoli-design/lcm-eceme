"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const m=require("./pilot-baseline.json"),p=require("./rebase-pilot.cjs");
const root=path.resolve(__dirname,"..");
const original=file=>JSON.parse(fs.readFileSync(path.join(root,file),"utf8"));
const changed=(file,mutate)=>{const a=original(file);mutate(a);return JSON.stringify(a);};
const request=(file,content=changed(file,a=>{a[0].desc.pt+=" [ensaio sintético 03G.18M]";}))=>({mode:"synthetic-rebase",acknowledgement:"REBASE_NO_RELEASE_AUTHORIZATION",observedCanonicalHead:m.canonicalRevision,historicalRevision:m.historicalRevision,administrativeSourceRevision:m.administrativeSourceRevision,path:file,version:1,content,contentDigest:p.sha256(content)});
const news="data_news.json",events="data_events.json";
const observation=r=>({state:"simulation_recorded",receiptDigest:r.receiptDigest,path:r.path,canonicalRevision:r.canonicalRevision,normalizedContentDigest:r.normalizedContentDigest});
test("pinned real files and asset inventory verified",()=>{const r=p.verifiedInputs();assert.equal(r.inputs[news].rows.length,2);assert.equal(r.inputs[events].rows.length,1);assert.equal(r.assets.length,56);});
for(const file of [news,events])test("synthetic rebase plan "+file,async()=>{const req=request(file);const r=await p.prepare(req);assert.equal(r.path,file);assert.equal(r.canonicalRevision,m.canonicalRevision);assert.deepEqual(r.changes,[{index:0,operation:"update",fields:["desc"]}]);assert.equal(r.requiresHumanReview,true);assert.equal(r.independentReviewCompleted,false);for(const f of ["publicationEnabled","mergeEnabled","deployEnabled","githubWriteEnabled","realDraftCreated"])assert.equal(r[f],false);assert.equal(r.receiptDigest,(await p.prepare(req)).receiptDigest);assert.ok(!Object.hasOwn(r,"content"));});
const negative=[
 ["explicit acknowledgement",r=>r.acknowledgement="approve",/EXPLICIT_SYNTHETIC_REBASE_REQUIRED/],
 ["non-synthetic mode",r=>r.mode="production",/EXPLICIT_SYNTHETIC_REBASE_REQUIRED/],
 ["unknown field",r=>r.release=true,/EXPLICIT_SYNTHETIC_REBASE_REQUIRED/],
 ["disallowed module",r=>r.path="data_publications.json",/MODULE_NOT_IN_PILOT/],
 ["stale head",r=>r.observedCanonicalHead="0".repeat(40),/STALE_CANONICAL_HEAD/],
 ["wrong history",r=>r.historicalRevision="0".repeat(40),/UNVERIFIED_HISTORY/],
 ["wrong source",r=>r.administrativeSourceRevision="0".repeat(40),/UNVERIFIED_HISTORY/],
 ["digest mismatch",r=>r.contentDigest="0".repeat(64),/CONTENT_DIGEST_MISMATCH/],
 ["invalid version",r=>r.version=0,/INVALID_DRAFT_VERSION/],
 ["oversized input",r=>{r.content="x".repeat(250001);r.contentDigest=p.sha256(r.content);},/CONTENT_DIGEST_MISMATCH/],
 ["no change",r=>{r.content=JSON.stringify(original(news));r.contentDigest=p.sha256(r.content)},/NO_CHANGES/],
 ["deleted news",r=>{r.content=changed(news,a=>a.pop());r.contentDigest=p.sha256(r.content)},/DELETE_NOT_SUPPORTED/],
 ["HTML injection",r=>{r.content=changed(news,a=>a[0].desc.pt="<script>x</script>");r.contentDigest=p.sha256(r.content)},/INVALID_CONTENT/],
 ["unknown image",r=>{r.content=changed(news,a=>a[0].image="not-in-inventory.png");r.contentDigest=p.sha256(r.content)},/UNAPPROVED_IMAGE/],
 ["invalid event ID",r=>{Object.assign(r,request(events,changed(events,a=>a[0].id+=10)))},/EVENT_ID_CONFLICT/],
 ["invalid link",r=>{Object.assign(r,request(events,changed(events,a=>a[0].material_link="javascript:alert(1)")))},/INVALID_CONTENT/]
];
for(const [name,mutate,err] of negative)test("denies "+name,async()=>{const req=request(news);mutate(req);await assert.rejects(p.prepare(req),err);});
for(const file of [news,events,"scripts/public-assets.json",m.gate.path,m.gate.safetyPath])test("drift denied: "+file,async()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),"lcm18m-"));try{for(const p of [...m.files.map(f=>f.path),m.gate.path,m.gate.safetyPath]){fs.mkdirSync(path.dirname(path.join(dir,p)),{recursive:true});fs.copyFileSync(path.join(root,p),path.join(dir,p));}fs.appendFileSync(path.join(dir,file)," ");await assert.rejects(p.prepare(request(news),{root:dir}),/CANONICAL_BLOB_DRIFT/);}finally{fs.rmSync(dir,{recursive:true,force:true});}});
test("reconciliation exact simulation matched",async()=>{const r=await p.prepare(request(news));assert.deepEqual(p.reconcile(r,observation(r)),{status:"SIMULATION_MATCHED",retryAllowed:false,publicationEnabled:false});});
for(const [key,value] of [["state","unknown"],["receiptDigest","bad"],["path",events],["canonicalRevision","bad"],["normalizedContentDigest","bad"]])test("reconciliation fail closed: "+key,async()=>{const r=await p.prepare(request(news));const o=observation(r);o[key]=value;assert.deepEqual(p.reconcile(r,o),{status:"RECONCILIATION_REQUIRED",retryAllowed:false,publicationEnabled:false});});
test("missing evidence reconciliation fail closed",async()=>{const r=await p.prepare(request(news));assert.equal(p.reconcile(r,null).status,"RECONCILIATION_REQUIRED");});
test("tampered expected receipt rejected",async()=>{const r=await p.prepare(request(news));assert.throws(()=>p.reconcile({...r,normalizedContentDigest:"bad"},observation(r)),/INVALID_EXPECTED_RECEIPT/);});
test("forged release flag rejected",async()=>{const r=await p.prepare(request(news));assert.throws(()=>p.reconcile({...r,mergeEnabled:true},observation(r)),/INVALID_EXPECTED_RECEIPT/);});
test("mutation of request after prepare call cannot alter receipt",async()=>{const req=request(news);const pending=p.prepare(req);req.path=events;req.contentDigest="bad";const r=await pending;assert.equal(r.path,news);assert.notEqual(r.inputContentDigest,"bad");});
