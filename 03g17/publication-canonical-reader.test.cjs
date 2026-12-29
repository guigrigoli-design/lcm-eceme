"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{execFileSync}=require("node:child_process");
const {createCanonicalReader,REVISION,PINS}=require("./publication-canonical-reader.cjs");
const source=p=>process.env.LCM_CANONICAL_FIXTURE_DIR?fs.readFileSync(path.join(process.env.LCM_CANONICAL_FIXTURE_DIR,p)):execFileSync("git",["show",REVISION+":"+p]);
const prefix="https://api.github.com/repos/guigrigoli-design/lcm-eceme";
function fixture(){
 const calls=[],identity={id:1137151282,full_name:"guigrigoli-design/lcm-eceme",private:false,default_branch:"main"},head={ref:"refs/heads/main",object:{type:"commit",sha:REVISION}};
 const file=p=>{const b=source(p);return {type:"file",path:p,sha:PINS[p],size:b.length,encoding:"base64",content:b.toString("base64")};};
 const f={calls,identity,head,mutate:x=>x};
 f.request=async(url,opt)=>{assert.equal(opt.method,"GET");assert.equal(opt.redirect,"manual");assert.equal(opt.cache,"no-store");assert.equal(opt.headers.Authorization,undefined);assert.ok(url.startsWith(prefix));calls.push(url);if(url===prefix)return Response.json(f.identity);if(url===prefix+"/git/ref/heads/main")return Response.json(f.head);const m=/\/contents\/(.+)\?ref=([a-f0-9]{40})$/.exec(url);assert.ok(m);assert.equal(m[2],REVISION);return Response.json(f.mutate(file(m[1])));};
 return f;
}
test("actual canonical blob bytes, asset inventory/order and immutable cache",async()=>{const f=fixture(),r=createCanonicalReader(f);assert.equal(await r.readHead(),REVISION);const a=await r.readCanonicalSnapshot({revision:REVISION,path:"data_news.json"});assert.equal(a.rows.length,2);assert.equal(a.assets.length,56);assert.deepEqual(a.assets,JSON.parse(source("scripts/public-assets.json")).filter(x=>/^[a-z0-9_-]+\.png$/.test(x)));a.rows.length=0;a.assets.length=0;const b=await r.readCanonicalSnapshot({revision:REVISION,path:"data_news.json"});assert.equal(b.rows.length,2);assert.equal(b.assets.length,56);assert.equal((await r.readCanonicalSnapshot({revision:REVISION,path:"data_events.json"})).rows.length,1);assert.equal(f.calls.filter(x=>x.includes("/contents/")).length,3);});
test("head never cached; moved main detected",async()=>{const f=fixture(),r=createCanonicalReader(f);assert.equal(await r.readHead(),REVISION);f.head.object.sha="0".repeat(40);assert.equal(await r.readHead(),"0".repeat(40));assert.equal(f.calls.filter(x=>x.endsWith("/git/ref/heads/main")).length,2);});
test("repository identity must match",async()=>{const f=fixture();f.identity.id=1;await assert.rejects(createCanonicalReader(f).readHead(),/REPOSITORY_MISMATCH/);});
test("wrong revision and arbitrary paths never request",async()=>{const f=fixture(),r=createCanonicalReader(f);await assert.rejects(r.readCanonicalSnapshot({revision:"0".repeat(40),path:"data_news.json"}),/STALE_BASE/);await assert.rejects(r.readCanonicalSnapshot({revision:REVISION,path:"../../.git/config"}),/MODULE_NOT_IN_PILOT/);assert.equal(f.calls.length,0);});
for(const [name,mutate] of [["changed bytes",x=>({...x,content:Buffer.from("[]").toString("base64"),size:2})],["wrong sha",x=>({...x,sha:"0".repeat(40)})],["wrong path",x=>({...x,path:"wrong.json"})],["wrong encoding",x=>({...x,encoding:"utf8"})]])test(name,async()=>{const f=fixture();f.mutate=mutate;await assert.rejects(createCanonicalReader(f).readCanonicalSnapshot({revision:REVISION,path:"data_news.json"}),/BLOB_MISMATCH/);});
for(const [status,headers,expected] of [[301,{},/READ_UNCONFIRMED/],[403,{},/READ_UNCONFIRMED/],[403,{"x-ratelimit-remaining":"0"},/RATE_LIMITED/],[429,{},/RATE_LIMITED/],[500,{},/UPSTREAM_UNAVAILABLE/],[503,{},/UPSTREAM_UNAVAILABLE/]])test("HTTP "+status+" fails closed with bounded diagnostic",async()=>{let count=0;const r=createCanonicalReader({request:async()=>{count++;return new Response("",{status,headers});}});await assert.rejects(r.readHead(),expected);assert.equal(count,1);});
const embedded=require("./publication-canonical-reader-pins.cjs");
test("embedded immutable bytes match every canonical Git blob exactly; no content endpoint requests",async()=>{
 for(const p of Object.keys(PINS))assert.deepEqual(Buffer.from(embedded[p],"base64"),source(p));
 const f=fixture(),r=createCanonicalReader({...f,embedded});
 assert.equal(await r.readHead(),REVISION);
 for(const p of ["data_news.json","data_events.json"]){const snap=await r.readCanonicalSnapshot({revision:REVISION,path:p});assert.deepEqual(snap.rows,JSON.parse(source(p)));assert.equal(snap.assets.length,56);}
 assert.equal(await r.readHead(),REVISION);assert.deepEqual(f.calls,[prefix,prefix+"/git/ref/heads/main",prefix+"/git/ref/heads/main"]);
 f.head.object.sha="0".repeat(40);assert.equal(await r.readHead(),"0".repeat(40));
});
test("corrupt or incomplete embedded data fails before any external requests",()=>{
 const f=fixture();for(const p of [{...embedded,"data_news.json":"W10="},{...embedded,"data_news.json":null},{"data_news.json":embedded["data_news.json"]},{...embedded,"extra":"W10="}])assert.throws(()=>createCanonicalReader({...f,embedded:p}),/BLOB_MISMATCH/);assert.equal(f.calls.length,0);
});
test("embedded data cannot substitute for live repository identity or head checks",async()=>{
 const f=fixture(),r=createCanonicalReader({...f,embedded});f.identity.id=7;await assert.rejects(r.readHead(),/REPOSITORY_MISMATCH/);
 let calls=0;const a=createCanonicalReader({embedded,request:async url=>{calls++;return url===prefix?Response.json(fixture().identity):new Response("",{status:429});}});await assert.rejects(a.readHead(),/RATE_LIMITED/);assert.equal(calls,2);
});

test("authenticated reader sends synthetic fine-grained token only to fixed canonical GET routes, never URL, output or redirects",async()=>{
 const token="github_pat_"+"Z".repeat(82),calls=[],f=fixture();
 const r=createCanonicalReader({readToken:token,embedded,request:async(url,opt)=>{
  assert.equal(opt.headers.Authorization,"Bearer "+token);
  assert.equal(opt.method,"GET");assert.equal(opt.redirect,"manual");assert.equal(opt.cache,"no-store");
  assert(!url.includes(token));assert([prefix,prefix+"/git/ref/heads/main"].includes(url));calls.push(url);
  return Response.json(url===prefix?f.identity:f.head);
 }});
 assert.equal(await r.readHead(),REVISION);
 assert.equal((await r.readCanonicalSnapshot({revision:REVISION,path:"data_news.json"})).rows.length,2);
 f.head.object.sha="0".repeat(40);assert.equal(await r.readHead(),"0".repeat(40));
 assert.equal(calls.length,3);assert(!JSON.stringify(r).includes(token));
});
test("credential config rejects classic tokens, invalid values and header injection",()=>{
 for(const readToken of ["","ghp_"+"x".repeat(36),"github_pat_short","github_pat_"+ "x".repeat(50)+"\r\nX-Evil: 1",null])assert.throws(()=>createCanonicalReader({request:()=>{},readToken}),/CONFIGURATION_REQUIRED/);
});
test("authenticated failures never retry anonymously, forward redirects or leak credential",async()=>{
 const readToken="github_pat_"+"S".repeat(82);
 for(const [status,headers,expected] of [[401,{},"CANONICAL_AUTH_UNCONFIRMED"],[403,{},"CANONICAL_AUTH_UNCONFIRMED"],[403,{"x-ratelimit-remaining":"0"},"CANONICAL_RATE_LIMITED"],[403,{"retry-after":"60"},"CANONICAL_RATE_LIMITED"],[429,{},"CANONICAL_RATE_LIMITED"],[302,{location:"https://example.org/"},"CANONICAL_READ_UNCONFIRMED"]]){
  let n=0;const r=createCanonicalReader({readToken,request:async(url,opt)=>{n++;assert.equal(url,prefix);assert.equal(opt.headers.Authorization,"Bearer "+readToken);return new Response("",{status,headers});}});
  await assert.rejects(r.readHead(),e=>e.message===expected&&!e.message.includes(readToken));assert.equal(n,1);
 }
});
