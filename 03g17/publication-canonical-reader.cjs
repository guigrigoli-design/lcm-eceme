"use strict";
// Server-only GitHub read adapter; credential confined to the pinned repository GET requests.
const {createHash}=require("node:crypto");
const ORIGIN="https://api.github.com/repos/guigrigoli-design/lcm-eceme";
const REVISION="bff46ab11c3d136a2aaf4b49c339ffc7ca9f1015";
const REPOSITORY_ID=1137151282;
const PINS=Object.freeze({"data_news.json":"232d8dcf9978b2290093e2a97a3af857eb9e6fd3","data_events.json":"94554661d28955df71544d034280fcb503fa7593","scripts/public-assets.json":"658c55a07aac0876aecb549aa5acf158366324d2"});
const sha=/^[a-f0-9]{40}$/;
const fail=c=>{throw Error(c);};
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const fineGrainedToken=v=>typeof v==="string"&&/^github_pat_[A-Za-z0-9_]{40,244}$/.test(v);
function createCanonicalReader({request,embedded,readToken}={}){
 if(typeof request!=="function"||(readToken!==undefined&&!fineGrainedToken(readToken)))fail("CANONICAL_READER_CONFIGURATION_REQUIRED");
 const cache=new Map();let identity=null;
 if(embedded!==undefined){
  if(!embedded||typeof embedded!=="object"||Object.keys(embedded).length!==Object.keys(PINS).length)fail("CANONICAL_BLOB_MISMATCH");
  for(const p of Object.keys(PINS)){if(!Object.hasOwn(embedded,p))fail("CANONICAL_BLOB_MISMATCH");cache.set(p,decode(p,embedded[p]));}
 }
 function decode(path,encoded,size){
  if(typeof encoded!=="string"||encoded.length>700000||!(/^[A-Za-z0-9+/]+={0,2}$/).test(encoded)||encoded.length%4!==0)fail("CANONICAL_BLOB_MISMATCH");
  const b=Buffer.from(encoded,"base64");
  if(b.toString("base64")!==encoded||b.length<1||b.length>500000||(size!==undefined&&b.length!==size)||blob(b)!==PINS[path])fail("CANONICAL_BLOB_MISMATCH");
  let data;try{data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(b));}catch{fail("CANONICAL_BLOB_MISMATCH");}
  if(!Array.isArray(data))fail("CANONICAL_BLOB_MISMATCH");return data;
 }
 async function get(suffix,max=1000000){
  let r;try{r=await request(ORIGIN+suffix,{method:"GET",headers:{Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"LCM-DEV-canonical-reader","Cache-Control":"no-cache",...(readToken===undefined?{}:{Authorization:"Bearer "+readToken})},redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(8000)});}catch{fail("CANONICAL_READ_UNCONFIRMED");}
  if(!r?.redirected&&(r?.status===429||(r?.status===403&&(r.headers?.get("x-ratelimit-remaining")==="0"||Boolean(r.headers?.get("retry-after"))))))fail("CANONICAL_RATE_LIMITED");
  if(!r?.redirected&&readToken!==undefined&&(r?.status===401||r?.status===403))fail("CANONICAL_AUTH_UNCONFIRMED");
  if(!r?.redirected&&r?.status>=500&&r.status<=599)fail("CANONICAL_UPSTREAM_UNAVAILABLE");
  if(r?.status!==200||r.redirected||!r.body||!/^application\/json(?:;|$)/i.test(r.headers.get("content-type")||""))fail("CANONICAL_READ_UNCONFIRMED");
  try{
   const reader=r.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let raw="",n=0;
   try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max){void reader.cancel().catch(()=>{});fail("CANONICAL_READ_UNCONFIRMED");}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{reader.releaseLock();}
   return JSON.parse(raw);
  }catch{fail("CANONICAL_READ_UNCONFIRMED");}
 }
 async function verifyIdentity(){
  if(identity)return true;
  const r=await get("");if(r?.id!==REPOSITORY_ID||r.full_name!=="guigrigoli-design/lcm-eceme"||r.private!==false||r.default_branch!=="main")fail("CANONICAL_REPOSITORY_MISMATCH");
  identity=true;return true;
 }
 async function readHead(){
  await verifyIdentity();const r=await get("/git/ref/heads/main",32768);
  if(r?.ref!=="refs/heads/main"||r.object?.type!=="commit"||!sha.test(r.object.sha||""))fail("CANONICAL_READ_UNCONFIRMED");
  // Never cache main: callers compare fresh head to REVISION, fail closed if it moved.
  return r.object.sha;
 }
 async function pinned(path){
  if(!Object.hasOwn(PINS,path))fail("MODULE_NOT_IN_PILOT");
  await verifyIdentity();
  if(!cache.has(path)){
   const r=await get("/contents/"+path+"?ref="+REVISION);
   if(r?.type!=="file"||r.path!==path||r.sha!==PINS[path]||r.encoding!=="base64"||!Number.isInteger(r.size)||r.size<1||r.size>500000||typeof r.content!=="string")fail("CANONICAL_BLOB_MISMATCH");
   cache.set(path,decode(path,r.content.replace(/[\r\n]/g,""),r.size));
  }
  return structuredClone(cache.get(path));
 }
 async function readCanonicalSnapshot({revision,path}={}){
  if(revision!==REVISION)fail("STALE_BASE");
  if(!["data_news.json","data_events.json"].includes(path))fail("MODULE_NOT_IN_PILOT");
  const [rows,inventory]=await Promise.all([pinned(path),pinned("scripts/public-assets.json")]);
  // Must mirror the verified historical DEV composition's asset filter, including order.
  const assets=inventory.filter(x=>typeof x==="string"&&/^[a-z0-9_-]+\.png$/.test(x));
  if(inventory.length!==79||assets.length!==56||new Set(assets).size!==56)fail("CANONICAL_ASSET_MISMATCH");
  return {sha:REVISION,rows,assets};
 }
 return Object.freeze({readHead,readCanonicalSnapshot});
}
module.exports={createCanonicalReader,REVISION,PINS,fineGrainedToken};
