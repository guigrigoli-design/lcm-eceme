const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),{spawnSync}=require("node:child_process");
const root=path.resolve(__dirname,".."),prod=path.join(root,"dist");
const mode=process.env.LCM_PREVIEW_MODE||"local-test",url=process.env.LCM_PREVIEW_URL,key=process.env.LCM_PREVIEW_PUBLIC_KEY;
assert.ok(url&&key,"Set preview URL and public key");
const inviteFlag=process.env.LCM_PREVIEW_INVITES||"false",presentation=process.env.LCM_PREVIEW_PRESENTATION||"testing",profilesReadOnly=process.env.LCM_PREVIEW_PROFILES_READONLY||"false";
assert.ok(["true","false"].includes(profilesReadOnly),"Invalid profiles read-only flag");
assert.ok(profilesReadOnly==="false"||mode==="development","Profile read-only operational flag restricted to DEV");
assert.ok(["testing","institutional"].includes(presentation),"Invalid presentation");
const out=path.join(root,mode==="production-candidate"?"dist-auth-release":"dist-auth-preview");
assert.ok(["true","false"].includes(inviteFlag),"Invalid invite flag");
const u=new URL(url);
assert.equal(u.href,u.origin+"/","Only exact origin allowed");
if(mode==="local-test"){
 assert.ok(u.origin==="http://127.0.0.1:54321","Only isolated local API allowed");
 if(!key.startsWith("sb_publishable_")){
  const parts=key.split(".");
  assert.equal(parts.length,3,"Expected local anon JWT");
  const claims=JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));
  assert.equal(claims.role,"anon","Refusing privileged key");
 }
}else if(mode==="development"){
 assert.equal(u.origin,"https://myfgimscxvczmkhxunij.supabase.co","Only DEV hosted API allowed");
 assert.ok(/^sb_publishable_[A-Za-z0-9_-]+$/.test(key),"Only publishable key");
}else if(mode==="production-candidate"){
 assert.equal(process.env.LCM_RELEASE_BUILD,"explicit-candidate-only","Explicit candidate build required");
 assert.equal(presentation,"institutional");assert.equal(u.origin,"https://fskzxgkvblyltxkkjmqs.supabase.co","Only PROD API allowed");
 assert.ok(/^sb_publishable_[A-Za-z0-9_-]+$/.test(key),"Only publishable key");
 assert.equal(inviteFlag,"false","Initial production candidate keeps invitations closed");
}else throw Error("Unsupported preview mode");
const built=spawnSync(process.execPath,[path.join(root,"scripts/build-static.cjs")],{cwd:root,stdio:"inherit"});assert.equal(built.status,0);
const pkg=JSON.parse(fs.readFileSync(path.join(root,"node_modules/@supabase/supabase-js/package.json"),"utf8"));assert.equal(pkg.version,"2.120.0");
fs.rmSync(out,{recursive:true,force:true});fs.cpSync(prod,out,{recursive:true});
const copy=(source,dest=source)=>{const target=path.join(out,dest);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(root,source),target)};
for(const f of ["auth-dev.html","auth-dev.css","js/lcm-auth.js","js/auth-i18n.js","js/auth-dev-page.js"])copy(f);
copy("node_modules/@supabase/supabase-js/dist/umd/supabase.js","vendor/supabase.js");
const lic=path.join(root,"node_modules/@supabase/supabase-js");
for(const name of fs.readdirSync(lic).filter(s=>/^(LICENSE|LICENCE|NOTICE|COPYING)(\.|$)/i.test(s)))if(fs.statSync(path.join(lic,name)).isFile())copy("node_modules/@supabase/supabase-js/"+name,"vendor/licenses/supabase-"+name);
fs.writeFileSync(path.join(out,"js/auth-dev-config.js"),"window.LCM_DEV_AUTH=Object.freeze("+JSON.stringify({url:u.origin,publishableKey:key,environment:mode,presentation,invitesEnabled:inviteFlag==="true",...(profilesReadOnly==="true"?{profileWritesEnabled:false}:{})})+");\n");
const app=path.join(out,"js/app_core.js");let source=fs.readFileSync(app,"utf8");
const needle='<p class="mb-6">${copy[2]}</p>';
assert.equal(source.split(needle).length,2,"Maintenance link insertion anchor changed");
if(presentation==="institutional"){
 const start=source.indexOf("function renderRestrictedMaintenance(app) {"),finish=source.indexOf("\n}",start);
 assert.ok(start>=0&&finish>start,"Maintenance function missing");
 const replacement='function renderRestrictedMaintenance(app) {\n const lang=["pt","en","es"].includes(app.lang)?app.lang:"pt";\n const copy={pt:["Área do Pesquisador","Acesso institucional para usuários autorizados.","Entrar"],en:["Researcher Area","Institutional access for authorized users.","Sign in"],es:["Área del Investigador","Acceso institucional para usuarios autorizados.","Iniciar sesión"]}[lang];\n return `<section class="container mx-auto px-4 py-12 max-w-3xl"><div class="bg-white rounded-lg shadow border-t-4 border-[#c5a059] p-6 sm:p-10"><h2 class="text-xl font-bold text-[#1e3a2c] mb-4">${copy[0]}</h2><p class="mb-6">${copy[1]}</p><a class="inline-block min-h-[44px] px-4 py-3 rounded bg-[#1e3a2c] text-white" href="auth-dev.html?lang=${lang}">${copy[2]}</a></div></section>`;\n}';
 source=source.slice(0,start)+replacement+source.slice(finish+2);
}else{
 source=source.replace(needle,needle+'<p class="mb-4"><a class="font-bold underline text-[#1e3a2c]" href="auth-dev.html?lang=${(["pt","en","es"].includes(app.lang)?app.lang:"pt")}">${({pt:"Acessar homologação de login",en:"Open login testing",es:"Acceder a la prueba de inicio de sesión"})[app.lang]||"Acessar homologação de login"}</a></p>');
}
fs.writeFileSync(app,source);
const csp="default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; connect-src 'self' "+u.origin+"; script-src 'self'; script-src-attr 'none'; style-src 'self'; img-src 'self' data:; font-src 'self'; frame-src 'none';";
const common="  X-Robots-Tag: noindex, nofollow, noarchive\n  Cache-Control: no-store\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Frame-Options: DENY\n";
const authHeaders=common+"  Content-Security-Policy: "+csp+"\n";
fs.writeFileSync(path.join(out,"_headers"),(mode==="production-candidate"?"":"/*\n"+common)+"/auth-dev\n"+authHeaders+"/auth-dev.html\n"+authHeaders);
assert.ok(!fs.existsSync(path.join(prod,"auth-dev.html")),"Production distribution must remain suspended");
console.log("LCM_AUTH_PREVIEW_READY "+mode);
