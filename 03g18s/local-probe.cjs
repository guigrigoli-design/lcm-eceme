"use strict";
// Probe the Wrangler local emulator, never the hosted Worker.
const assert=require("node:assert/strict"),http=require("node:https");
const port=Number(process.argv[2]);assert(Number.isInteger(port)&&port>1024&&port<65536);
function probe(path,method="GET"){
 return new Promise((resolve,reject)=>{const req=http.request({hostname:"127.0.0.1",rejectUnauthorized:false,port,path,method,headers:{Host:"lcm-eceme-dev.guigrigoli.workers.dev","Content-Type":"application/json"},timeout:3000},r=>{const chunks=[];r.on("data",c=>chunks.push(c));r.on("end",()=>resolve({status:r.statusCode,location:r.headers.location,body:Buffer.concat(chunks).toString()}));});req.on("error",reject);req.on("timeout",()=>req.destroy(Error("timeout")));req.end(method==="POST"?'{"proposalDigest":"'+"a".repeat(64)+'"}':undefined);});
}
(async()=>{
 let r;for(let i=0;i<60;i++){try{r=await probe("/api/admin/publication/observe","POST");break;}catch{await new Promise(r=>setTimeout(r,1000));}}
 assert(r,"LOCAL_RUNTIME_UNAVAILABLE");assert.equal(r.status,404);assert.equal(JSON.parse(r.body).error,"OBSERVER_DISABLED");
 const admin=await probe("/api/admin/snapshot","POST");assert([403,503].includes(admin.status),"UNPROTECTED_SNAPSHOT");
 let asset=await probe("/auth-dev.html");
 if([301,302,307,308].includes(asset.status)){
  const u=new URL(asset.location,"https://lcm-eceme-dev.guigrigoli.workers.dev/auth-dev.html");
  assert.equal(u.origin,"https://lcm-eceme-dev.guigrigoli.workers.dev","STATIC_REDIRECT_WRONG_ORIGIN");assert.equal(u.pathname,"/auth-dev","STATIC_REDIRECT_WRONG_PATH");assert(!u.search&&!u.hash);
  asset=await probe(u.pathname);
 }
 assert.equal(asset.status,200);assert(asset.body.includes('id="observer-read-only-panel" hidden inert'));
 console.log("LCM_18S_WORKERD_PASS disabled_observer protected_snapshot actual_asset");
})().catch(e=>{console.error("LCM_18S_WORKERD_FAILED",e.message);process.exitCode=1;});
