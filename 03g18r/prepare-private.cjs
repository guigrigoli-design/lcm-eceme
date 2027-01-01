"use strict";
// Offline local assembly only. No deployment commands, secrets or real snapshot.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),assert=require("node:assert/strict"),{createHash}=require("node:crypto"),{Script}=require("node:vm");
const {checked}=require("../03g18p/prepare-private.cjs"),{stage}=require("../03g18q/prepare-private.cjs"),compose=require("./central-compose.cjs"),pins=require("./source-pins.json");
const sha=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const read=(r,f)=>fs.readFileSync(path.join(r,f),"utf8");
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,"LEGACY_ANCHOR_CHANGED");return s.replace(a,b);};
const closure=["03g18q/observer-http.cjs","03g18q/observer-worker.cjs","03g18q/private-runtime/dev-access-verifier.cjs","03g18p/observer-composed.cjs","03g18p/private-runtime/dev-session-verifier.cjs","03g18p/private-runtime/dev-supabase-session-verifier.cjs","03g18o/dev-observer.cjs","03g17/publication-canonical-reader.cjs","03g17/publication-canonical-reader-pins.cjs","tools/content-review/gate.cjs","js/content-safety.js"];
function build({publicRoot,runtimeRoot,sandboxRoot,hostRoot}){
 for(const p of pins)checked({public:publicRoot,sandbox:sandboxRoot,host:hostRoot}[p.source],p.path,p.blob);
 for(const p of pins.filter(x=>x.path.startsWith("03g18q/")))checked(path.resolve(__dirname,".."),p.path,p.blob);
 const manifest=JSON.parse(read(publicRoot,"scripts/protected-dev-runtime.json"));
 for(const [p,b] of Object.entries(manifest))checked(runtimeRoot,p,b);
 const qstage=stage({publicRoot,runtimeRoot}),dest=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-18r-synthetic-"));fs.chmodSync(dest,0o700);
 const write=(p,b)=>{const f=path.join(dest,p);fs.mkdirSync(path.dirname(f),{recursive:true,mode:0o700});fs.writeFileSync(f,b,{flag:"wx",mode:0o600});};
 const draft=require(path.join(publicRoot,"03g9c/dev-drafts/integrate.cjs")),pub=require(path.join(publicRoot,"03g17/publication-compose.cjs")),{wire}=require(path.join(publicRoot,"03g17/compose-publication-dev.cjs"));
 try{
  for(const [p,b] of Object.entries(manifest)){
   const raw=checked(runtimeRoot,p,b);
   if(p==="wrangler.dev.json"){const cfg=JSON.parse(raw);assert.equal(cfg.name,"lcm-eceme-dev");assert.equal(cfg.preview_urls,false);assert(!cfg.route&&!cfg.routes&&!cfg.account_id&&!cfg.env);write("wrangler-reference-only.json",raw);continue;}
   if(p==="tools/dev-worker/runtime.cjs"){write(p,read(qstage,"03g18q/wired-runtime-source.cjs"));continue;}
   let s=raw.toString("utf8");
   if(draft.serverPaths.includes(p)){s=draft.server(s,p);if(pub.serverPaths.includes(p))s=pub.server(s,p);}
   write(p,s);
  }
  write("js/content-safety.js",read(sandboxRoot,"js/content-safety.js"));
  const gate=read(qstage,"tools/content-review/gate.cjs"),safety=read(qstage,"js/content-safety.js");
  write("03g17/canonical-gate.cjs",once(gate,'require("../../js/content-safety.js")','require("./canonical-safety.js")'));write("03g17/canonical-safety.js",safety);
  write("tools/content-review/dev-draft-store.cjs",pub.server(read(publicRoot,"03g9b/dev-drafts/worker-store.cjs"),"tools/content-review/dev-draft-store.cjs"));
  for(const p of ["pilot.cjs","publication-transport.cjs","publication-service.cjs","publication-canonical-reader.cjs","publication-canonical-reader-pins.cjs","publication-runtime.cjs"]){
   let s=read(publicRoot,"03g17/"+p);if(["pilot.cjs","publication-transport.cjs"].includes(p))s=once(s,'require("../tools/content-review/gate.cjs")','require("./canonical-gate.cjs")');write("03g17/"+p,s);
  }
  for(const p of closure)write("03g18q/runtime-isolated/"+p,fs.readFileSync(path.join(qstage,p)));
  // Import exact sandbox fixtures only from outside the staged runtime graph.
  const fixture=require(path.join(sandboxRoot,"tools/admin-center/fixtures.js")),png=[...new Set([...Object.values(fixture.assets).flat(),"synthetic-legacy.png"])],assets=Object.fromEntries(["members","domains","ic","news"].map(k=>[k,[...png]]));
  const snapshot=require(path.join(dest,"tools/content-review/dev-prepared-snapshot.cjs")).seal({data:fixture.data,assets});
  write("private-server/snapshot.json",JSON.stringify(snapshot));
  const original=read(dest,"worker-dev.mjs");
  // Node ESM requires a JSON import attribute. Preserve the pinned Worker entry
  // unchanged and create a test-only equivalent that Node can actually load.
  write("worker-local-test.mjs",once(original,'from "./private-server/snapshot.json";','from "./private-server/snapshot.json" with {type:"json"};'));
  const d=require(path.join(sandboxRoot,"tools/migration/compose-admin-dev.cjs")).composeDev({html:read(hostRoot,"auth-dev.html"),controller:read(hostRoot,"js/auth-dev-page.js"),fragment:read(sandboxRoot,"tools/admin-center/institutional-panel.html"),editor:read(sandboxRoot,"tools/admin-center/editor.js"),digest:snapshot.snapshotDigest});
  const polish=require(path.join(sandboxRoot,"tools/admin-center/polish-interface.cjs"));
  let html=pub.browser(draft.browser(polish.page(d.html,{host:true}),"auth-dev.html"),"auth-dev.html");
  write("central-overlay/auth-dev.html",compose.page(html));
  write("central-overlay/js/auth-dev-page.js",d.controller);
  for(const f of ["js/lcm-auth.js","js/auth-i18n.js"])write("central-overlay/"+f,read(hostRoot,f));
  const browser={"safety":"js/content-safety.js","academic-model":"tools/academic-catalog/model.cjs","members-model":"tools/member-catalog/model.cjs","structure-model":"tools/research-structure/model.cjs","ic-model":"tools/ic-catalog/model.cjs","intro-model":"tools/institutional-content/model.cjs","admin-model":"tools/admin-center/model.cjs","connected-client":"tools/admin-center/connected-client.js","institutional-session":"tools/admin-center/institutional-session.js","dev-transport":"tools/admin-center/dev-transport.js","dev-client":"tools/admin-center/institutional-dev-client.js"};
  for(const [name,p] of Object.entries(browser)){
   let s=read(sandboxRoot,p),rel="lcm-admin/"+name+".js";if(draft.browserPaths.includes(rel))s=draft.browser(s,rel);if(pub.browserPaths.includes(rel))s=pub.browser(s,rel);write("central-overlay/"+rel,s);
  }
  write("central-overlay/lcm-admin/admin-editor.js",pub.browser(draft.browser(polish.editor(d.editor),"lcm-admin/admin-editor.js"),"lcm-admin/admin-editor.js"));
  write("central-overlay/lcm-admin/institutional-mount.js",compose.mount(read(sandboxRoot,"tools/admin-center/institutional-mount.js")));
  write("central-overlay/lcm-admin/dev-baseline.js",d.baseline);
  for(const [p,f] of [["03g9c/dev-drafts/browser-client.js","draft-client.js"],["03g9c/dev-drafts/browser-ui.js","draft-ui.js"],["03g17/publication-review-ui.js","publication-review-ui.js"],["03g17/publication-submission-ui.js","publication-submission-ui.js"],["03g18q/observer-browser.js","observer-browser.js"]])write("central-overlay/lcm-admin/"+f,read(publicRoot,p));
  // No generated auth configuration, vendor SDK or public asset bundle: no
  // browser or upload readiness claim. The overlay is not a public asset root.
  const scripts=[...compose.page(html).matchAll(/<script src="([^"]+)"/g)].map(x=>x[1]);const missing=scripts.filter(p=>!fs.existsSync(path.join(dest,"central-overlay",p)));assert.deepEqual(missing,["vendor/supabase.js","js/auth-dev-config.js"]);
  const walk=(root,rel="")=>fs.readdirSync(path.join(root,rel),{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(root,path.join(rel,e.name)):[path.join(rel,e.name)]);
  for(const p of walk(dest,"central-overlay").filter(p=>p.endsWith(".js")))new Script(read(dest,p));
  // Synthetic fixture transport bridge used by Node tests, not copied to candidate.
  const f=read(qstage,"03g18q/fixture.cjs");fs.writeFileSync(path.join(qstage,"03g18q/fixture-18r.cjs"),once(f," f.env={"," f.request=request;\n f.env={"),{flag:"wx",mode:0o600});
  const files=walk(dest).sort().map(p=>({path:p,blob:sha(fs.readFileSync(path.join(dest,p))),bytes:fs.statSync(path.join(dest,p)).size}));
  const result={status:"SYNTHETIC_WORKER_GRAPH_ASSEMBLED_NOT_DEPLOYABLE",workerEntryVerified:true,runtimeManifestCount:Object.keys(manifest).length,snapshotDigest:snapshot.snapshotDigest,serverClosure:closure,overlayMissingScripts:missing,publicAssetBundleComplete:false,deployable:false,files};
  write("local-composition-receipt.json",JSON.stringify(result,null,2)+"\n");
  return {dest,qstage,result};
 }catch(e){fs.rmSync(dest,{recursive:true,force:true});fs.rmSync(qstage,{recursive:true,force:true});throw e;}
}
module.exports={build,closure};
if(require.main===module){assert(process.argv.length===6&&process.env.LCM_18R_BUILD==="explicit-synthetic-local-only","EXPLICIT_LOCAL_BUILD_REQUIRED");const r=build({publicRoot:process.argv[2],runtimeRoot:process.argv[3],sandboxRoot:process.argv[4],hostRoot:process.argv[5]});console.log(JSON.stringify({dest:r.dest,qstage:r.qstage,files:r.result.files.length}));}
