"use strict";
// Assemble a deployable DEV candidate in a private directory; never invokes Cloudflare or uploads.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),assert=require("node:assert/strict"),{execFileSync}=require("node:child_process"),{createHash}=require("node:crypto");
const root=path.resolve(__dirname,".."),builder=require("./build-operational-dev.cjs"),plan=require("../docs/03g9a-operational-dev.json"),pinned=require("./protected-dev-runtime.json");
const sourceRev="52ec60d855f08564db9512d34c5edcb61cff3d1c";
const sha=b=>createHash("sha256").update(b).digest("hex");
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const files=["auth-dev.html","js/auth-dev-page.js","lcm-admin/panel.css",...["safety","academic-model","members-model","structure-model","ic-model","intro-model","admin-model","connected-client","institutional-session","admin-editor","institutional-mount","dev-transport","dev-client","dev-baseline"].map(x=>"lcm-admin/"+x+".js")].sort();
const safe=p=>typeof p==="string"&&/^[a-zA-Z0-9_./-]+$/.test(p)&&!p.startsWith("/")&&!p.split("/").some(s=>!s||s==="."||s==="..");
function read(dir,p){
 assert(safe(p),"UNSAFE_PATH");let q=dir;const parts=p.split("/");
 for(let i=0;i<parts.length;i++){q=path.join(q,parts[i]);const s=fs.lstatSync(q);assert(!s.isSymbolicLink()&&(i===parts.length-1?s.isFile():s.isDirectory()),"UNSAFE_STAGE_FILE");}
 return fs.readFileSync(q);
}
function write(dir,p,b){assert(safe(p),"UNSAFE_PATH");const q=path.join(dir,p);fs.mkdirSync(path.dirname(q),{recursive:true,mode:0o700});fs.writeFileSync(q,b,{flag:"wx",mode:0o600});}
function walk(dir,prefix=""){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{assert(!e.isSymbolicLink()&&(e.isFile()||e.isDirectory()),"UNSAFE_STAGE_FILE");const p=prefix+e.name;return e.isDirectory()?walk(path.join(dir,e.name),p+"/"):[p];});}
function once(s,a,b){assert.equal(s.split(a).length,2,"CONTROLLER_ANCHOR_CHANGED");return s.replace(a,b);}
function composeController(s){
 s=once(s,"let inviteEpoch=0,profilesEpoch=0;","let inviteEpoch=0,profilesEpoch=0,adminMount=null;");
 s=once(s,'$("optional-mfa").hidden=s.profile?.role==="administrator";','$("optional-mfa").hidden=s.profile?.role==="administrator";\n adminMount?.synchronize();');
 return once(s,"const controller=createLcmAuthController(client,render);","const controller=createLcmAuthController(client,render);\n if(LCM_DEV_AUTH.environment==='development'&&LCM_DEV_AUTH.url==='https://myfgimscxvczmkhxunij.supabase.co'&&LCM_DEV_AUTH.invitesEnabled===false&&location.origin==='https://lcm-eceme-dev.guigrigoli.workers.dev'){adminMount=LCMInstitutionalAdmin.mount({client,controller,localProposalMode:true});}");
}
function verifyOverlay(dir){
 const p=JSON.parse(read(dir,"dev-build-input.json"));
 assert.equal(p.kind,"lcm-dev-build-input-v1");assert.equal(p.sourceRevision,sourceRev);assert.equal(p.baseRevision,plan.source.base);assert.match(p.snapshotDigest,/^[a-f0-9]{64}$/);
 assert.deepEqual(Object.keys(p.overlay).sort(),files,"OVERLAY_MANIFEST_MISMATCH");
 const overlay=path.join(dir,"private-overlay");assert(!fs.lstatSync(overlay).isSymbolicLink()&&fs.lstatSync(overlay).isDirectory(),"UNSAFE_OVERLAY");
 assert.deepEqual(walk(overlay).sort(),files,"OVERLAY_INVENTORY_MISMATCH");
 const entries=new Map(files.map(f=>{const b=read(dir,"private-overlay/"+f);assert.equal(sha(b),p.overlay[f],"OVERLAY_DIGEST_MISMATCH");return [f,b];}));
 assert.equal(entries.get("lcm-admin/dev-baseline.js").toString(),"globalThis.LCMDevBaseline=Object.freeze({digest:"+JSON.stringify(p.snapshotDigest)+"});\n","BASELINE_DIGEST_MISMATCH");
 const html=entries.get("auth-dev.html").toString();assert(html.includes("Central Administrativa — DEV")&&html.includes("dev-client.js")&&!html.includes("institutional-local-client.js"),"OVERLAY_NOT_DEV");
 return {p,entries};
}
function verifyConfig(raw){
 const c=JSON.parse(raw);
 assert.equal(c.name,plan.target.worker);assert.equal(c.main,"worker-dev.mjs");assert.equal(c.assets.directory,"./dist-auth-preview");assert.equal(c.assets.binding,"ASSETS");assert.equal(c.workers_dev,true);assert.equal(c.preview_urls,false);assert.deepEqual(c.assets.run_worker_first,["/api","/api/*"]);assert(!c.routes&&!c.route&&!c.account_id&&!c.env,"UNSAFE_WORKER_TARGET");
 return c;
}
function compose({privateStage,key}){
 assert.equal(process.versions.node.split(".")[0],"22","NODE_22_REQUIRED");
 const stage=fs.realpathSync(privateStage),tmp=fs.realpathSync(os.tmpdir()),repo=fs.realpathSync(root);
 assert(stage!==repo&&!stage.startsWith(repo+path.sep)&&!repo.startsWith(stage+path.sep),"PRIVATE_STAGE_OUTSIDE_REPOSITORY_REQUIRED");
 assert(tmp!==repo&&!tmp.startsWith(repo+path.sep),"PRIVATE_OUTPUT_OUTSIDE_REPOSITORY_REQUIRED");
 builder.config({mode:"build",key});
 // Stage provenance and actual runtime, not a static-only replacement.
 const server=new Map(Object.entries(pinned).map(([p,digest])=>{const b=read(stage,p);assert.equal(blob(b),digest,"PINNED_RUNTIME_MISMATCH");return [p,b];}));
 verifyConfig(server.get("wrangler.dev.json"));
 const {p,entries}=verifyOverlay(stage);
 const original=execFileSync("git",["show",plan.source.base+":js/auth-dev-page.js"],{cwd:root,maxBuffer:1024*1024}).toString();
 assert.equal(entries.get("js/auth-dev-page.js").toString(),composeController(original),"PREVIOUS_CONTROLLER_MISMATCH");
 const current=read(root,"js/auth-dev-page.js").toString();
 assert(current.includes('const profilesReadOnly=LCM_DEV_AUTH.profileWritesEnabled===false;')&&current.includes("if(!profilesReadOnly)li.append(button)")&&current.includes("if(profilesReadOnly||!isAdmin()||epoch!==profilesEpoch)return;"),"PROFILE_WRITE_GUARD_MISSING");
 entries.set("js/auth-dev-page.js",Buffer.from(composeController(current)));
 assert.equal(blob(read(root,"auth-dev.html")),"8df353cea7656d312de5dd35efd45ac92284dfde","AUTH_HTML_ANCHOR_CHANGED");
 const pub=read(root,"data_publications.json");
 assert.deepEqual(JSON.parse(read(stage,"data_publications.json")),JSON.parse(pub),"PRIVATE_STAGE_CLASSIFICATION_MISMATCH");
 const raw=read(stage,"private-server/snapshot.json");
 const dest=fs.mkdtempSync(path.join(tmp,"lcm-protected-dev-"));fs.chmodSync(dest,0o700);
 try{
  for(const [f,b] of server)write(dest,f,b);
  const safety=read(root,"js/content-safety.js");assert.equal(blob(safety),plan.source.targetValidatorBlob,"VALIDATOR_MISMATCH");write(dest,"js/content-safety.js",safety);
  // Load only pinned, hash-verified runtime sources from the new private directory.
  const {openSnapshot,seal}=require(path.join(dest,"tools/content-review/dev-prepared-snapshot.cjs"));
  const snap=openSnapshot({raw,expectedDigest:p.snapshotDigest}).read();
  const dataPaths={intro:"data_intro.json",news:"data_news.json",events:"data_events.json",domains_info:"data_domains.json",researchers:"data_researchers.json",coordinators:"data_coordinators.json",emeriti:"data_emeriti.json",publications:"data_publications.json",theses:"data_theses.json",ic:"data_ic.json"};
  const data=Object.fromEntries(Object.entries(dataPaths).map(([k,f])=>[k,JSON.parse(read(root,f))]));
  const png=JSON.parse(read(root,"scripts/public-assets.json")).filter(x=>typeof x==="string"&&/^[a-z0-9_-]+\.png$/.test(x));
  assert.equal(png.length,56,"PUBLIC_IMAGE_INVENTORY_MISMATCH");
  const assets=Object.fromEntries(["members","domains","ic","news"].map(k=>[k,[...png]]));
  const normalized=seal({data,assets});
  assert.equal(normalized.snapshotDigest,p.snapshotDigest,"SNAPSHOT_SITE_DATA_MISMATCH");
  assert.deepEqual(snap,normalized,"SNAPSHOT_CONTENT_MISMATCH");
  write(dest,"private-server/snapshot.json",raw);
  const build=builder.run({mode:"build",key});
  assert.equal(build.publicDigest,plan.source.expectedPublicDigest);
  const preview=path.join(root,"dist-auth-preview"),base=walk(preview);
  assert(!base.some(f=>f.startsWith("private-")||f.startsWith("lcm-admin/")||f.startsWith("api/")),"BASE_PREVIEW_UNSAFE");
  for(const f of base)if(!entries.has(f))write(dest,"dist-auth-preview/"+f,read(preview,f));
  for(const [f,b] of entries)write(dest,"dist-auth-preview/"+f,b);
  assert.deepEqual(walk(path.join(dest,"dist-auth-preview")).sort(),[...new Set([...base,...files])].sort(),"FINAL_ASSET_INVENTORY");
  const config=read(dest,"dist-auth-preview/js/auth-dev-config.js").toString();
  assert(config.includes('"environment":"development"')&&config.includes('"invitesEnabled":false')&&config.includes('"profileWritesEnabled":false')&&config.includes(plan.target.supabaseProject),"ACTIVATION_GUARD_MISSING");
  // Private evidence, not part of assets. No raw keys, snapshot contents or records in the report.
  const evidence={status:"COMPOSED_PROTECTED_DEV_NOT_UPLOADED",worker:plan.target.worker,sourceRevision:sourceRev,publicDigest:build.publicDigest,snapshotDigest:p.snapshotDigest,assets:walk(path.join(dest,"dist-auth-preview")).length,editorialWritesEnabled:false,profileWritesEnabled:false,invitesEnabled:false,hostedAuthVerified:false};
  write(dest,"composition-receipt.json",Buffer.from(JSON.stringify(evidence,null,2)+"\n"));
  return {...evidence,privateDirectory:dest};
 }catch(e){fs.rmSync(dest,{recursive:true,force:true});throw e;}
}
module.exports={composeController,verifyOverlay,verifyConfig,compose,files};
if(require.main===module){try{assert(process.argv.length===3&&process.env.LCM_DEV_FUNCTIONAL_BUILD==="explicit-dev-only","EXPLICIT_DEV_BUILD_REQUIRED");console.log(JSON.stringify(compose({privateStage:process.argv[2],key:process.env.LCM_DEV_PUBLISHABLE_KEY}),null,2));}catch(e){console.error("PROTECTED_DEV_COMPOSITION_UNCONFIRMED:",/^[A-Z][A-Z0-9_]*$/.test(e.message)?e.message:e.code??e.name);process.exitCode=1;}}
