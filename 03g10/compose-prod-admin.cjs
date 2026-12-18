"use strict";
// Build only, private output. Never deploys, uploads, uses DEV credentials, or changes a public asset.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),assert=require("node:assert/strict"),{execFileSync}=require("node:child_process");
const prod=require("./derive-prod.cjs");
const OPERATIONAL="49557aac3534b23d14f2f552bec2f67c8ac8eaf2",REFERENCE="792fe1c1e430b355a6667c0c3324b8bb05e9c3c8",BASE="1d04d278528f770bf098d28b4e778600e14f3c6b",DEV_DIGEST="431f3a5f9ce5f716cd8a83d1d4db19557ee4010043f5ce36970b3e12a164e943";
const read=(r,p)=>fs.readFileSync(path.join(r,p));
const str=(r,p)=>read(r,p).toString("utf8");
const git=(d,...a)=>execFileSync("git",a,{cwd:d,encoding:"utf8"}).trim();
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,"PROD_COMPOSITION_ANCHOR_CHANGED");return s.replace(a,b);};
function controller(s){
 // Replace the entire legacy three-environment gate before transposition, not individual substrings.
 const lines=s.split("\n"),guards=lines.filter(l=>l.startsWith("if(!window.LCM_DEV_AUTH||"));assert.equal(guards.length,1);
 s=once(s,guards[0],`if(!window.LCM_DEV_AUTH||LCM_DEV_AUTH.environment!=="production-candidate"||location.origin!==${JSON.stringify(prod.TARGET.origin)}||LCM_DEV_AUTH.url!==${JSON.stringify(prod.TARGET.authOrigin)}||LCM_DEV_AUTH.invitesEnabled!==false||LCM_DEV_AUTH.profileWritesEnabled!==false){render({phase:"login",error:"Ambiente de homologação não configurado."});$("login").querySelectorAll("input,button").forEach(e=>e.disabled=true);return;}`);
 s=prod.transform(s);
 // Existing recovery and invitation callback configuration remains untouched. This endpoint signs in only.
 s=once(s,'const setupLink=["invite","recovery"].includes(callback.get("type"));','const setupLink=false;');
 s=once(s,'else if(event==="PASSWORD_RECOVERY"&&session){setupPending=true;setTimeout(verifySetupSession,0);}','else if(event==="PASSWORD_RECOVERY"&&session){void controller.logout();}');
 s=once(s,'detectSessionInUrl:true','detectSessionInUrl:false');
 s=once(s,'$("recover").onclick=()=>{if($("email").reportValidity())controller.recover($("email").value,location.origin+location.pathname);};','$("recover").hidden=true;$("recover").disabled=true;');
 s=once(s,'$("setup").onsubmit=e=>{e.preventDefault();const pw=$("new-password").value;$("new-password").value="";controller.setPassword(pw);};','$("setup").onsubmit=e=>{e.preventDefault();$("new-password").value="";};');
 assert(s.includes('LCMInstitutionalAdmin.mount')&&s.includes('const profilesReadOnly=LCM_DEV_AUTH.profileWritesEnabled===false;'));
 return s;
}
function html(s){
 s=prod.transform(s);
 s=once(s,'href="index.html"','href="https://cienciasmilitares.org/"');
 s=once(s,'<title>LCM | Homologação de acesso</title>','<title>LCM | Central Administrativa restrita</title>');
 s=once(s,'<section id="connected-panel"','<p class="notice">Base de preparação: revisão canônica de 17/12/2026, com classificação aprovada em DEV. Não representa necessariamente o portal público vigente. Nenhuma alteração é publicada por esta Central.</p><section id="connected-panel"');
 s=once(s,'Ambiente de homologação. Utilize somente contas fictícias autorizadas.','Acesso restrito a usuários autorizados. Não compartilhe suas credenciais.');
 s=once(s,'ECEME — Ambiente de desenvolvimento','ECEME — Acesso institucional');
 s=once(s,'id="recover"','id="recover" hidden disabled');
 return s;
}
function config(key){
 assert(/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key),"PUBLISHABLE_KEY_REQUIRED");
 return "window.LCM_DEV_AUTH=Object.freeze("+JSON.stringify({url:prod.TARGET.authOrigin,publishableKey:key,environment:prod.TARGET.mode,presentation:"institutional",invitesEnabled:false,profileWritesEnabled:false})+");\n";
}
function wrangler(){
 return {name:prod.TARGET.worker,main:"worker-dev.mjs",compatibility_date:"2026-12-07",compatibility_flags:["nodejs_compat"],workers_dev:true,preview_urls:false,assets:{directory:"./dist-admin-prod",binding:"ASSETS",not_found_handling:"none",run_worker_first:true},keep_vars:true,secrets:{required:["LCM_PROD_PUBLISHABLE_KEY","LCM_PROD_SNAPSHOT_DIGEST","LCM_PROD_ACCESS_TEAM_ORIGIN","LCM_PROD_ACCESS_AUDIENCE","LCM_PROD_ACCESS_ALLOWED_EMAIL","LCM_PROD_DRAFT_HMAC_SECRET"]}};
}
function compose({operational,reference,stage,key,synthetic=false}){
 assert.equal(process.versions.node.split(".")[0],"22","NODE_22_REQUIRED");
 assert.equal(synthetic,key==="sb_publishable_SYNTHETIC_PROD_CI_ONLY","PROD_KEY_MODE_MISMATCH");
 assert.equal(git(operational,"rev-parse","HEAD"),OPERATIONAL);assert.equal(git(reference,"rev-parse","HEAD"),REFERENCE);
 for(const r of [operational,reference])assert.equal(git(r,"status","--porcelain","--untracked-files=no"),"","TRACKED_CHANGES");
 // The verified DEV build runs locally with a deliberately fake, nonusable key, never a DEV or PROD credential.
 const old=require(path.join(operational,"scripts/compose-protected-dev.cjs")).compose({privateStage:stage,key:"sb_publishable_BUILD_PLACEHOLDER_ONLY"});
 assert.equal(old.snapshotDigest,DEV_DIGEST);assert.equal(old.worker,prod.DEV.worker);
 const source=old.privateDirectory, dest=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-admin-prod-private-"));fs.chmodSync(dest,0o700);
 function write(p,b){assert(/^[a-zA-Z0-9_./-]+$/.test(p)&&!p.split("/").some(x=>!x||x==="."||x===".."));const f=path.join(dest,p);fs.mkdirSync(path.dirname(f),{recursive:true,mode:0o700});fs.writeFileSync(f,b,{flag:"wx",mode:0o600});}
 try{
  const patch=require(path.join(reference,"03g9c/dev-drafts/integrate.cjs")),pins=require(path.join(operational,"scripts/protected-dev-runtime.json"));
  for(const p of Object.keys(pins).filter(p=>p!=="wrangler.dev.json")){
   let s=str(source,p);if(patch.serverPaths.includes(p))s=patch.server(s,p);
   write(p,prod.server(s,p));
  }
  write("js/content-safety.js",read(source,"js/content-safety.js"));
  write("tools/content-review/dev-draft-store.cjs",read(__dirname,"prod-drafts/worker-store.cjs"));
  const before=require(path.join(source,"tools/content-review/dev-prepared-snapshot.cjs")).openSnapshot({raw:read(source,"private-server/snapshot.json"),expectedDigest:DEV_DIGEST}).read();
  assert.equal(before.baseRevision,BASE);
  const snapshot=require(path.join(dest,"tools/content-review/dev-prepared-snapshot.cjs")).seal({data:before.data,assets:before.assets});
  assert.equal(snapshot.environment,prod.TARGET.mode);assert.equal(snapshot.baseRevision,BASE);assert.notEqual(snapshot.snapshotDigest,DEV_DIGEST);
  write("private-server/snapshot.json",JSON.stringify(snapshot)+"\n");
  const a=path.join(source,"dist-auth-preview");
  for(const f of ["auth-dev.css","brasao-lcm.png","js/lcm-auth.js","js/auth-i18n.js","vendor/supabase.js"])write("dist-admin-prod/"+f,read(a,f));
  const license=path.join(a,"vendor/licenses");if(fs.existsSync(license))for(const f of fs.readdirSync(license))write("dist-admin-prod/vendor/licenses/"+f,read(license,f));
  for(const f of fs.readdirSync(path.join(a,"lcm-admin"))){
   const p="lcm-admin/"+f;let s=str(a,p);
   if(patch.browserPaths.includes(p))s=patch.browser(s,p);
   s=p==="lcm-admin/dev-baseline.js"?"globalThis.LCMDevBaseline=Object.freeze({digest:"+JSON.stringify(snapshot.snapshotDigest)+"});\n":prod.browser(s,p);
   write("dist-admin-prod/"+p,s);
  }
  for(const [from,to] of [["browser-client.js","draft-client.js"],["browser-ui.js","draft-ui.js"]])write("dist-admin-prod/lcm-admin/"+to,prod.browser(str(path.join(reference,"03g9c/dev-drafts"),from),"lcm-admin/"+to));
  const page=html(patch.browser(str(a,"auth-dev.html"),"auth-dev.html"));
  write("dist-admin-prod/auth-dev.html",page);write("dist-admin-prod/index.html",page);
  write("dist-admin-prod/js/auth-dev-page.js",controller(str(a,"js/auth-dev-page.js")));
  write("dist-admin-prod/js/auth-dev-config.js",config(key));
  write("dist-admin-prod/_headers","/*\n  Cache-Control: no-store, private\n  X-Robots-Tag: noindex, nofollow, noarchive\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' "+prod.TARGET.authOrigin+"; base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors 'none'\n");
  write("wrangler.prod-admin.json",JSON.stringify(wrangler(),null,2)+"\n");
  const receipt={status:"PROD_ADMIN_PRIVATE_COMPOSED_NOT_UPLOADED",worker:prod.TARGET.worker,baseline:BASE,devClassificationDigest:DEV_DIGEST,snapshotDigest:snapshot.snapshotDigest,synthetic,publicationEnabled:false,invitesEnabled:false,profileWritesEnabled:false};
  write("composition-receipt.json",JSON.stringify(receipt,null,2)+"\n");
  return {...receipt,privateDirectory:dest};
 }catch(e){fs.rmSync(dest,{recursive:true,force:true});throw e;}finally{fs.rmSync(source,{recursive:true,force:true});}
}
module.exports={compose,controller,html,config,wrangler};
if(require.main===module){assert(process.argv.length===5&&process.env.LCM_PROD_ADMIN_BUILD==="explicit-private-admin-only","EXPLICIT_PRIVATE_BUILD_REQUIRED");const synthetic=process.env.LCM_PROD_ADMIN_SYNTHETIC==="1";const r=compose({operational:process.argv[2],reference:process.argv[3],stage:process.argv[4],key:process.env.LCM_PROD_PUBLISHABLE_KEY,synthetic});console.log("LCM_PROD_RESULT "+JSON.stringify(r));}
