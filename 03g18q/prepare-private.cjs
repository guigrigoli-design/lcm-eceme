"use strict";
// Build-only and offline; the entire observer dependency tree is kept isolated
// from the legacy Central gate, which has a different historical snapshot.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {Script}=require("node:vm");
const {prepare,checked}=require("../03g18p/prepare-private.cjs");
const pins=require("./source-pins.json");
function stage({publicRoot,runtimeRoot}){
 for(const p of pins){const root=p.source==="private-runtime"?runtimeRoot:publicRoot;checked(root,p.path,p.blob);}
 // Ensure the executed parent builder and parent files exactly match GitHub.
 for(const p of pins.filter(x=>x.path.startsWith("03g18p/")))checked(path.resolve(__dirname,".."),p.path,p.blob);
 const dest=prepare({publicRoot,runtimeRoot});
 const write=(p,b)=>{const out=path.join(dest,p);fs.mkdirSync(path.dirname(out),{recursive:true,mode:0o700});fs.writeFileSync(out,b,{flag:"wx",mode:0o600});};
 try{
  const p=pins.find(x=>x.path.endsWith("dev-access-verifier.cjs"));
  write("03g18q/private-runtime/dev-access-verifier.cjs",checked(runtimeRoot,p.path,p.blob));
  for(const name of ["observer-http.cjs","observer-worker.cjs","fixture.cjs","observer-http.test.cjs","observer-browser.js","browser-fixture.cjs","browser-test.py","browser-unit.test.cjs"])write("03g18q/"+name,fs.readFileSync(path.join(__dirname,name)));
  const raw=pins.find(x=>x.path==="tools/dev-worker/runtime.cjs");
  const prior=checked(runtimeRoot,raw.path,raw.blob).toString("utf8");
  const draft=require(path.join(publicRoot,"03g9c/dev-drafts/integrate.cjs"));
  const publication=require(path.join(publicRoot,"03g17/publication-compose.cjs"));
  const {wire}=require(path.join(publicRoot,"03g17/compose-publication-dev.cjs"));
  const composed=wire(publication.server(draft.server(prior,raw.path),raw.path));
  const wired=wireRuntime(composed);
  // Validate the actual reconstructed prior runtime and the new export patch.
  new Script(composed);new Script(wired);
  assert.equal(wired.replace('const {mountObserver}=require("../../03g18q/runtime-isolated/03g18q/observer-worker.cjs");\nmodule.exports={createWorker:snapshot=>mountObserver(createWorker(snapshot),{request:(url,opt)=>fetch(url,opt),now:()=>Math.floor(Date.now()/1000)})};', "module.exports={createWorker};"),composed,"PRIOR_RUNTIME_MUTATED");
  write("03g18q/wired-runtime-source.cjs",Buffer.from(wired));
  return dest;
 }catch(e){fs.rmSync(dest,{recursive:true,force:true});throw e;}
}
// For subsequent full private Worker composition only, one exact export anchor;
// the bundled observer lives under a nested tree, not the existing gate paths.
function wireRuntime(source){
 assert.equal(typeof source,"string");const anchor="module.exports={createWorker};";
 assert.equal(source.split(anchor).length,2,"DEV_WORKER_EXPORT_ANCHOR_CHANGED");
 assert(!source.includes("mountObserver"),"ALREADY_WIRED");
 return source.replace(anchor,'const {mountObserver}=require("../../03g18q/runtime-isolated/03g18q/observer-worker.cjs");\nmodule.exports={createWorker:snapshot=>mountObserver(createWorker(snapshot),{request:(url,opt)=>fetch(url,opt),now:()=>Math.floor(Date.now()/1000)})};');
}
module.exports={stage,wireRuntime};
if(require.main===module){assert(process.argv.length===4&&process.env.LCM_18Q_BUILD==="explicit-private-local-only","EXPLICIT_LOCAL_BUILD_REQUIRED");console.log(stage({publicRoot:process.argv[2],runtimeRoot:process.argv[3]}));}
