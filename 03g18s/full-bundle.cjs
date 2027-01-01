"use strict";
// Private CI rehearsal only; no deployable config, real key, remote write or upload.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),{createHash}=require("node:crypto"),{execFileSync}=require("node:child_process");
const {stage,wireRuntime}=require("../03g18q/prepare-private.cjs"),{checked}=require("../03g18p/prepare-private.cjs"),{closure}=require("../03g18r/prepare-private.cjs"),central=require("../03g18r/central-compose.cjs");
const OP="49557aac3534b23d14f2f552bec2f67c8ac8eaf2",MAIN="bff46ab11c3d136a2aaf4b49c339ffc7ca9f1015",SNAP="431f3a5f9ce5f716cd8a83d1d4db19557ee4010043f5ce36970b3e12a164e943",PUBLIC="87d38dbea5fc1ec77ed8fada6d7c3a45f98416a710e2e31abbd033788a6446ec",KEY="sb_publishable_BUILD_PLACEHOLDER_ONLY";
const hash=b=>createHash("sha256").update(b).digest("hex");
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const read=(r,p)=>fs.readFileSync(path.join(r,p));
function git(r,...args){return execFileSync("git",args,{cwd:r,maxBuffer:40*1024*1024});}
function put(r,p,b,replace=false){const f=path.join(r,p);fs.mkdirSync(path.dirname(f),{recursive:true,mode:0o700});if(replace)assert(fs.lstatSync(f).isFile()&&!fs.lstatSync(f).isSymbolicLink());fs.writeFileSync(f,b,{flag:replace?"w":"wx",mode:0o600});}
function walk(r,p=""){return fs.readdirSync(path.join(r,p),{withFileTypes:true}).flatMap(e=>{assert(e.isDirectory()||e.isFile(),"UNSAFE_BUNDLE_ENTRY");const f=path.join(p,e.name);return e.isDirectory()?walk(r,f):[f];}).sort();}
function comparePublic(repo,paths){
 assert.equal(paths.length,79);assert.equal(new Set(paths).size,79);
 const differences=[];
 for(const p of paths){const a=git(repo,"rev-parse",OP+":"+p).toString().trim(),b=git(repo,"rev-parse",MAIN+":"+p).toString().trim();if(a!==b)differences.push({path:p,operational:a,canonical:b});}
 assert.deepEqual(differences,[{path:"index.html",operational:"086bd37b0bf6613acaef3ea9a0289e22e5bbdc3f",canonical:"2e92972250d5332eb7f3708b64eeb4cf06d62f6a"}],"CANONICAL_ASSET_DRIFT");
 return differences;
}
function materialize(repo,operational,publicRoot,runtimeRoot){
 const pinsets=[require("../03g18p/source-pins.json"),require("../03g18q/source-pins.json")].flat();
 for(const p of pinsets){
  if(p.source==="private-runtime"){checked(runtimeRoot,p.path,p.blob);continue;}
  const b=git(repo,"show",p.commit+":"+p.path);assert.equal(blob(b),p.blob,"PIN_MISMATCH "+p.path);
  const f=path.join(publicRoot,p.path);
  if(fs.existsSync(f))assert.deepEqual(fs.readFileSync(f),b);else put(publicRoot,p.path,b);
 }
 const manifest=JSON.parse(read(operational,"scripts/protected-dev-runtime.json"));
 assert.equal(Object.keys(manifest).length,20);
 for(const [p,b] of Object.entries(manifest))checked(runtimeRoot,p,b);
}
function assignLocalConfig(c){
 assert.equal(c.name,"lcm-eceme-dev");assert.equal(c.main,"worker-dev.mjs");assert.equal(c.preview_urls,false);assert(!c.routes&&!c.route&&!c.account_id&&!c.env);
 assert.deepEqual(c.assets,{...c.assets,directory:"./dist-auth-preview",binding:"ASSETS",run_worker_first:["/api","/api/*"]});
 // Build-only configuration deliberately cannot designate the operational name.
 return {...c,name:"lcm-03g18s-local-only",workers_dev:false,preview_urls:false,vars:{...c.vars,LCM_DEV_PUBLICATION_MODE:"disabled",LCM_DEV_OBSERVER_MODE:"disabled"}};
}
function verifyAssets(root,baseline){
 const assets=path.join(root,"dist-auth-preview"),files=walk(assets),before=baseline.filter(p=>p!=="lcm-admin/observer-browser.js");
 assert.deepEqual(files,[...before,"lcm-admin/observer-browser.js"].sort(),"ASSET_INVENTORY_CHANGED");
 for(const f of files)assert(!/(?:^|\/)(?:private-server|private-runtime|snapshot\.json|fixture[^/]*|node_modules|\.git)(?:\/|$)/i.test(f),"PRIVATE_ASSET_LEAK");
 const html=read(assets,"auth-dev.html").toString(),scripts=[...html.matchAll(/<script src="([^"]+)"/g)].map(x=>x[1]),styles=[...html.matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(x=>x[1]);
 assert(scripts.includes("vendor/supabase.js")&&scripts.includes("js/auth-dev-config.js")&&styles.includes("auth-dev.css")&&styles.includes("lcm-admin/panel.css"));
 for(const p of [...scripts,...styles])assert(files.includes(p),"MISSING_REFERENCED_ASSET "+p);
 const config=read(assets,"js/auth-dev-config.js").toString();
 assert(config.includes('"publishableKey":"'+KEY+'"')&&config.includes('"environment":"development"')&&config.includes('"invitesEnabled":false')&&config.includes('"profileWritesEnabled":false'));
 assert.equal(html.match(/id="observer-read-only-panel" hidden inert/g).length,1);
 assert(!read(assets,"index.html").toString().includes("lcm-eceme-admin-prod.guigrigoli.workers.dev"),"PROD_NAVIGATION_IN_REHEARSAL");
 return {count:files.length,scripts:scripts.length,styles:styles.length,digest:hash(JSON.stringify(files.map(p=>[p,hash(read(assets,p))])))};
}
function compose({repo,operational,priorRoot,stageRoot,publicRoot}){
 const receipt=JSON.parse(read(priorRoot,"publication-composition-receipt.json"));
 assert.equal(receipt.status,"DEV_PUBLICATION_PRIVATE_COMPOSED_NOT_UPLOADED");assert.equal(receipt.worker,"lcm-eceme-dev");assert.equal(receipt.syntheticKey,true);assert.equal(receipt.snapshotDigest,SNAP);assert.equal(receipt.publicDigest,PUBLIC);
 assert.equal(receipt.publicationEnabled,false);assert.equal(receipt.invitesEnabled,false);assert.equal(receipt.profileWritesEnabled,false);
 const diffs=comparePublic(repo,JSON.parse(read(operational,"scripts/public-assets.json")));
 materialize(repo,operational,publicRoot,stageRoot);
 const q=stage({publicRoot,runtimeRoot:stageRoot});
 const assets=path.join(priorRoot,"dist-auth-preview"),baseline=walk(assets),raw=read(priorRoot,"tools/dev-worker/runtime.cjs").toString(),wired=wireRuntime(raw);
 assert.equal(wired,read(q,"03g18q/wired-runtime-source.cjs").toString(),"RUNTIME_DIVERGED_FROM_18Q");
 put(priorRoot,"tools/dev-worker/runtime.cjs",wired,true);
 for(const p of closure)put(priorRoot,"03g18q/runtime-isolated/"+p,read(q,p));
 put(assets,"auth-dev.html",central.page(read(assets,"auth-dev.html").toString()),true);
 put(assets,"lcm-admin/institutional-mount.js",central.mount(read(assets,"lcm-admin/institutional-mount.js").toString()),true);
 put(assets,"lcm-admin/observer-browser.js",read(q,"03g18q/observer-browser.js"));
 const snap=JSON.parse(read(priorRoot,"private-server/snapshot.json"));assert.equal(snap.snapshotDigest,SNAP);
 assert.equal(blob(read(priorRoot,"worker-dev.mjs")),JSON.parse(read(operational,"scripts/protected-dev-runtime.json"))["worker-dev.mjs"]);
 const summary=verifyAssets(priorRoot,baseline),cfg=assignLocalConfig(JSON.parse(read(priorRoot,"wrangler.publication-dev.json")));
 // Remove operational configs before handing off to tooling. No secrets or upload path.
 for(const p of ["wrangler.dev.json","wrangler.publication-dev.json"])fs.rmSync(path.join(priorRoot,p));
 put(priorRoot,"wrangler.local-only.json",JSON.stringify(cfg,null,2)+"\n");
 const f=read(q,"03g18q/fixture.cjs").toString();assert.equal(f.split(" f.env={").length,2);put(q,"03g18q/fixture-18s.cjs",f.replace(" f.env={"," f.request=request;\n f.env={"));
 const result={status:"HISTORICAL_PRIVATE_ASSETS_COMPOSED_NOT_UPLOADED",canonicalSource:MAIN,historicalSource:OP,publicDigest:PUBLIC,snapshotDigest:SNAP,canonicalDifferences:diffs,assetSummary:summary,isolatedRuntimeFiles:closure.length,syntheticKey:true,observerEnabled:false,publicationEnabled:false,deployable:false};
 put(priorRoot,"18s-local-receipt.json",JSON.stringify(result,null,2)+"\n");
 return {q,result};
}
module.exports={compose,verifyAssets,assignLocalConfig,comparePublic,materialize,walk,KEY};
if(require.main===module){assert.equal(process.env.LCM_18S_MODE,"explicit-ci-no-upload");assert.equal(process.argv.length,7);const [repo,operational,priorRoot,stageRoot,publicRoot]=process.argv.slice(2);const out=compose({repo,operational,priorRoot,stageRoot,publicRoot});console.log("LCM_18S_RESULT "+JSON.stringify(out.result));console.log("LCM_18S_Q "+out.q);}
