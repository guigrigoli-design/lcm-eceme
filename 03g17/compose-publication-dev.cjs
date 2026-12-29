"use strict";
// Build-only, synthetic credential, private filesystem; never upload or deploy.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),{execFileSync}=require("node:child_process"),{createHash}=require("node:crypto");
const pub=require("./publication-compose.cjs");
const OP="49557aac3534b23d14f2f552bec2f67c8ac8eaf2",REF="792fe1c1e430b355a6667c0c3324b8bb05e9c3c8";
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const git=(r,...a)=>execFileSync("git",a,{cwd:r,encoding:"utf8"}).trim();
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,"WORKER_BINDING_ANCHOR_CHANGED");return s.replace(a,b);};
function wire(s){
 s=once(s,'const {createDevAccessHttp}=require("../content-review/dev-access-http.cjs");','const {createDevAccessHttp}=require("../content-review/dev-access-http.cjs");\nconst {runtimeFactory}=require("../../03g17/publication-runtime.cjs");');
 s=once(s,'env.LCM_DEV_DRAFT_HMAC_SECRET];','env.LCM_DEV_DRAFT_HMAC_SECRET,env.LCM_DEV_PUBLICATION_MODE,env.LCM_DEV_PUBLICATION_HMAC_SECRET,env.LCM_DEV_CANONICAL_GITHUB_READ_TOKEN];');
 s=once(s,'const handler=createDevAccessHttp(', 'const publicationFactory=runtimeFactory({mode:cfg[6],secret:cfg[7],readToken:cfg[8],draftSecret:cfg[5],authOrigin:AUTH,publishableKey:cfg[0],request,now});\n     const handler=createDevAccessHttp(');
 return once(s,'draftSecret:cfg[5]},access:', 'draftSecret:cfg[5],...(publicationFactory?{publicationFactory}:{})},access:');
}
function compose({operational,reference,stage,key="sb_publishable_BUILD_PLACEHOLDER_ONLY",real=false}){
 assert.equal(typeof real,"boolean");assert(real?/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key)&&!/SYNTHETIC|PLACEHOLDER/i.test(key):key==="sb_publishable_BUILD_PLACEHOLDER_ONLY","DEV_KEY_MODE_MISMATCH");
 assert.equal(git(operational,"rev-parse","HEAD"),OP);assert.equal(git(reference,"rev-parse","HEAD"),REF);
 for(const r of [operational,reference])assert.equal(git(r,"status","--porcelain","--untracked-files=no"),"","TRACKED_CHANGES");
 const old=require(path.join(operational,"scripts/compose-protected-dev.cjs")).compose({privateStage:stage,key});
 const dest=old.privateDirectory,assets=path.join(dest,"dist-auth-preview");
 const read=p=>fs.readFileSync(p,"utf8"),patch=(p,f)=>fs.writeFileSync(p,f(read(p)),{mode:0o600});
 const write=(p,b)=>{const f=path.join(dest,p);fs.mkdirSync(path.dirname(f),{recursive:true,mode:0o700});fs.writeFileSync(f,b,{flag:"wx",mode:0o600});};
 try{
  assert.equal(old.worker,"lcm-eceme-dev");assert.equal(old.snapshotDigest,"431f3a5f9ce5f716cd8a83d1d4db19557ee4010043f5ce36970b3e12a164e943");
  require(path.join(reference,"03g9c/dev-drafts/integrate.cjs")).integrate(dest);
  patch(path.join(dest,"tools/content-review/dev-draft-store.cjs"),s=>pub.server(s,"tools/content-review/dev-draft-store.cjs"));
  for(const p of pub.serverPaths)patch(path.join(dest,p),s=>p==="tools/dev-worker/runtime.cjs"?wire(pub.server(s,p)):pub.server(s,p));
  for(const p of pub.browserPaths)patch(path.join(assets,p),s=>pub.browser(s,p));
  for(const p of ["publication-review-ui.js","publication-submission-ui.js"])write("dist-auth-preview/lcm-admin/"+p,read(path.join(__dirname,p)));
  // Keep the tested canonical gate separate from the sandbox gate used by legacy drafts.
  const gate=read(path.join(__dirname,"../tools/content-review/gate.cjs"));
  assert.equal(blob(Buffer.from(gate)),"97ad041101881dac5d40f190fe9072dbf5eb2013");
  const safety=read(path.join(__dirname,"../js/content-safety.js"));assert.equal(blob(Buffer.from(safety)),"84f1d1a275ba86bc79a9a6464b2c7511b32ae274");
  write("03g17/canonical-gate.cjs",once(gate,'require("../../js/content-safety.js")','require("./canonical-safety.js")'));
  write("03g17/canonical-safety.js",safety);
  for(const p of ["pilot.cjs","publication-transport.cjs","publication-service.cjs","publication-canonical-reader.cjs","publication-canonical-reader-pins.cjs","publication-runtime.cjs"]){
   let s=read(path.join(__dirname,p));if(["pilot.cjs","publication-transport.cjs"].includes(p))s=once(s,'require("../tools/content-review/gate.cjs")','require("./canonical-gate.cjs")');write("03g17/"+p,s);
  }
  const cfg=JSON.parse(read(path.join(dest,"wrangler.dev.json")));
  assert.equal(cfg.name,"lcm-eceme-dev");assert.equal(cfg.preview_urls,false);assert(!cfg.route&&!cfg.routes&&!cfg.account_id&&!cfg.env);
  // The isolated build explicitly disables runtime review; no real key or HMAC included.
  cfg.vars={...cfg.vars,LCM_DEV_PUBLICATION_MODE:real?require("./publication-runtime.cjs").ENABLE:"disabled"};
 if(real){cfg.keep_vars=true;cfg.secrets={required:["LCM_ACCESS_ALLOWED_EMAIL","LCM_ACCESS_AUDIENCE","LCM_ACCESS_TEAM_ORIGIN","LCM_DEV_PUBLISHABLE_KEY","LCM_DEV_SNAPSHOT_DIGEST","LCM_DEV_DRAFT_HMAC_SECRET","LCM_DEV_PUBLICATION_HMAC_SECRET","LCM_DEV_CANONICAL_GITHUB_READ_TOKEN"]};}
  write("wrangler.publication-dev.json",JSON.stringify(cfg,null,2)+"\n");
  const receipt={status:"DEV_PUBLICATION_PRIVATE_COMPOSED_NOT_UPLOADED",worker:old.worker,snapshotDigest:old.snapshotDigest,publicDigest:old.publicDigest,syntheticKey:!real,reviewEnabled:false,reviewEnabledIfPromoted:real,publicationEnabled:false,invitesEnabled:false,profileWritesEnabled:false,paths:pub.paths};
  write("publication-composition-receipt.json",JSON.stringify(receipt,null,2)+"\n");
  return {...receipt,privateDirectory:dest};
 }catch(e){fs.rmSync(dest,{recursive:true,force:true});throw e;}
}
module.exports={compose,wire};
if(require.main===module){assert(process.argv.length===5&&process.env.LCM_DEV_PUBLICATION_BUILD==="explicit-private-synthetic-only","EXPLICIT_PRIVATE_BUILD_REQUIRED");console.log("LCM_DEV_PUBLICATION_RESULT "+JSON.stringify(compose({operational:process.argv[2],reference:process.argv[3],stage:process.argv[4]})));}
