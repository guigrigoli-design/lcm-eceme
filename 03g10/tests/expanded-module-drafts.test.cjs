"use strict";
// Actual candidate's model, gates, signer and Worker; synthetic snapshot and RPC only.
const test=require("node:test"),assert=require("node:assert/strict"),path=require("node:path"),{randomUUID,createHash}=require("node:crypto"),{build}=require("./fixture.cjs");
const cases=[
 ["news","data_news.json","desc","pt"],["events","data_events.json","desc","pt"],
 ["researchers","data_researchers.json","role","pt"],["coordinators","data_coordinators.json","bio","pt"],
 ["emeriti","data_emeriti.json","bio","pt"],["domains_info","data_domains.json","description","pt"],
 ["publications","data_publications.json","title"],["theses","data_theses.json","title"],
 ["ic.coords","data_ic.json","bio","pt"],["ic.docs","data_ic.json","title"],["ic.students","data_ic.json","bio","pt"]
];
const route="/api/admin/drafts/";
async function ok(response){const body=await response.json();assert.equal(response.status,200,JSON.stringify(body));assert.equal(body.ok,true);assert.equal(body.data.writeEnabled,false);assert.equal(body.data.deployEnabled,false);return body.data;}
for(const [section,file,field,lang] of cases)test(section+": prepare, save, list, recover, archive, baseline unchanged",async t=>{
 const f=build();t.after(f.cleanup);
 const {createCenter,FIELDS}=require(path.join(f.tmp,"tools/admin-center/model.cjs"));
 const center=createCenter({data:f.snapshot.data,assets:f.snapshot.assets}),first=center.select(section)[0],input=Object.fromEntries(FIELDS[section].map(k=>[k,structuredClone(first[k])]));
 if(lang)input[field][lang]+=" [TESTE SINTÉTICO]";else input[field]+=" [TESTE SINTÉTICO]";
 center.edit(section,section==="domains_info"?first.id:0,input);
 const edited=center.snapshot()[section.split(".")[0]],raw=f.getRaw(file,edited),id=randomUUID();
 const prep=await ok(await f.call("/api/admin/prepare",{raw}));
 assert.equal(prep.path,file);assert.equal(prep.requiresHumanReview,true);assert.deepEqual(prep.proposedData,edited);
 assert.match(prep.digest,/^[0-9a-f]{64}$/);
 assert.equal((await ok(await f.call(route+"save",{id,expectedVersion:"0",raw}))).version,1);
 assert.equal((await ok(await f.call(route+"list"))).drafts.length,1);
 assert.deepEqual(JSON.parse((await ok(await f.call(route+"load",{id}))).content),edited);
 assert.equal((await ok(await f.call(route+"archive",{id,expectedVersion:"1",expectedArchived:"false",archived:"true"}))).status,"changed");
 assert.equal((await ok(await f.call(route+"load",{id}))).status,"not_found");
 assert.deepEqual((await ok(await f.call("/api/admin/snapshot"))).data,f.snapshot.data);
});
test("IC admission preparation is atomic, assigns domain only to new researcher and changes no live source",async t=>{
 const f=build();t.after(f.cleanup);
 const s=f.snapshot,student=s.data.ic.students[0],role=structuredClone(s.data.researchers[0].role),photo=s.assets.members.find(x=>x==="synthetic-portrait-a.png");
 assert(!Object.hasOwn(student,"domain_id"));
 const raw=JSON.stringify({kind:"institutional-prod-admission-request-v1",...Object.fromEntries(["repository","repositoryId","environment","schema","baseRevision","snapshotDigest"].map(k=>[k,s[k]])),index:0,studentDigest:createHash("sha256").update(JSON.stringify(student)).digest("hex"),domain_id:1,role,photo});
 const p=await ok(await f.call("/api/admin/admission/prepare",{raw}));
 assert.equal(p.atomicFilesRequired,true);assert.equal(p.admissionEffective,false);assert.equal(p.requiresHumanReview,true);
 assert.deepEqual(p.proposedFiles["data_ic.json"].students,s.data.ic.students.slice(1));
 const r=p.proposedFiles["data_researchers.json"];
 assert.deepEqual(r.slice(0,-1),s.data.researchers);assert.equal(r.at(-1).domain_id,1);assert.equal(r.at(-1).name,student.name);
 assert.deepEqual((await ok(await f.call("/api/admin/snapshot"))).data,s.data);
 assert.equal(f.rows.size,0);assert.equal((await f.call("/api/admin/admission/submit")).status,404);
});
test("deny illegal domain, counters, IC assignment, deletion, invalid envelope and publishing",async t=>{
 const f=build();t.after(f.cleanup);
 const attempts=[
 ["data_domains.json","domains_info",a=>{a[0].id=4;}],
 ["data_domains.json","domains_info",a=>{a[0].title.pt+=" [INVÁLIDO]";}],
 ["data_publications.json","publications",a=>{a[0].downloads+=1;}],
 ["data_researchers.json","researchers",a=>{a[0].domain_id=4;}],
 ["data_ic.json","ic",a=>{a.students[0].domain_id=1;}],
 ["data_news.json","news",a=>{a.splice(0,1);}]
 ];
 for(const [file,bucket,mutate] of attempts){
  const a=structuredClone(f.snapshot.data[bucket]);mutate(a);const raw=f.getRaw(file,a);
  for(const [endpoint,payload] of [["/api/admin/prepare",{raw}],[route+"save",{raw,id:randomUUID(),expectedVersion:"0"}]]){
   const res=await f.call(endpoint,payload);
   // Check dedicated validation error mapping; no generic service outage for invalid content.
   const expected=file==="data_publications.json"?"NONCANONICAL_OR_IMMUTABLE":file==="data_news.json"?"DELETE_NOT_SUPPORTED":"INVALID_CONTENT";
   assert.equal(res.status,400,file+" "+endpoint);
   assert.deepEqual(await res.json(),{ok:false,error:expected});
  }
 }
 assert.equal(f.rows.size,0);
 assert.equal((await f.call("/api/admin/submit")).status,404);
 assert.equal((await f.call("/api/admin/admission/submit")).status,404);
});
