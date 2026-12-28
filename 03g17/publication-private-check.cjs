"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
async function main(){
 const root=path.resolve(process.argv[2]),receipt=require(path.join(root,"publication-composition-receipt.json")),cfg=require(path.join(root,"wrangler.publication-dev.json"));
 assert.equal(receipt.status,"DEV_PUBLICATION_PRIVATE_COMPOSED_NOT_UPLOADED");assert.equal(receipt.reviewEnabled,false);assert.equal(receipt.publicationEnabled,false);assert.equal(cfg.vars.LCM_DEV_PUBLICATION_MODE,"disabled");
 assert.equal(fs.statSync(root).mode&0o777,0o700);
 const snapshot=require(path.join(root,"private-server/snapshot.json"));assert.equal(snapshot.snapshotDigest,receipt.snapshotDigest);
 const {createWorker}=require(path.join(root,"tools/dev-worker/runtime.cjs"));
 const worker=createWorker(snapshot),origin="https://lcm-eceme-dev.guigrigoli.workers.dev";
 let calls=0;const prev=globalThis.fetch;globalThis.fetch=()=>{calls++;throw Error("NETWORK_FORBIDDEN");};
 try{
  for(const uri of ["/api/admin/publication/publish","/api/admin/publication/deploy","/api/admin/publication/merge","/api/admin/publication/execute"])assert.equal((await worker.fetch(new Request(origin+uri,{method:"POST"}),{})).status,404);
  assert.equal((await worker.fetch(new Request("https://cienciasmilitares.org/api/admin/publication/submit",{method:"POST"}),{})).status,404);
  assert.equal(calls,0);
 }finally{globalThis.fetch=prev;}
 const {runtimeFactory}=require(path.join(root,"03g17/publication-runtime.cjs"));
 assert.equal(runtimeFactory({mode:"disabled"}),undefined);
 const html=fs.readFileSync(path.join(root,"dist-auth-preview/auth-dev.html"),"utf8");assert(html.includes("publication-review-ui.js")&&html.includes("publication-submission-ui.js"));
 assert(!fs.existsSync(path.join(root,"dist-auth-preview/private-server"))&&!fs.existsSync(path.join(root,"dist-auth-preview/03g17")));
 console.log("PUBLICATION_PRIVATE_COMPOSITION_OK",JSON.stringify({worker:receipt.worker,paths:receipt.paths.length,reviewEnabled:false,publicationEnabled:false,syntheticKey:true}));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
