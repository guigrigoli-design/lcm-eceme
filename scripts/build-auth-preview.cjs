const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),{spawnSync}=require("node:child_process");
const root=path.resolve(__dirname,".."),out=path.join(root,"dist-auth-preview"),prod=path.join(root,"dist");
const mode=process.env.LCM_PREVIEW_MODE||"local-test",url=process.env.LCM_PREVIEW_URL,key=process.env.LCM_PREVIEW_PUBLIC_KEY;
assert.ok(url&&key,"Set preview URL and public key");
const inviteFlag=process.env.LCM_PREVIEW_INVITES||"false";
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
}else throw Error("Unsupported preview mode; production forbidden");
const built=spawnSync(process.execPath,[path.join(root,"scripts/build-static.cjs")],{cwd:root,stdio:"inherit"});assert.equal(built.status,0);
const pkg=JSON.parse(fs.readFileSync(path.join(root,"node_modules/@supabase/supabase-js/package.json"),"utf8"));assert.equal(pkg.version,"2.120.0");
fs.rmSync(out,{recursive:true,force:true});fs.cpSync(prod,out,{recursive:true});
const copy=(source,dest=source)=>{const target=path.join(out,dest);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(root,source),target)};
for(const f of ["auth-dev.html","auth-dev.css","js/lcm-auth.js","js/auth-dev-page.js"])copy(f);
copy("node_modules/@supabase/supabase-js/dist/umd/supabase.js","vendor/supabase.js");
const lic=path.join(root,"node_modules/@supabase/supabase-js");
for(const name of fs.readdirSync(lic).filter(s=>/^(LICENSE|LICENCE|NOTICE|COPYING)(\.|$)/i.test(s)))if(fs.statSync(path.join(lic,name)).isFile())copy("node_modules/@supabase/supabase-js/"+name,"vendor/licenses/supabase-"+name);
fs.writeFileSync(path.join(out,"js/auth-dev-config.js"),"window.LCM_DEV_AUTH=Object.freeze("+JSON.stringify({url:u.origin,publishableKey:key,environment:mode,invitesEnabled:inviteFlag==="true"})+");\n");
const app=path.join(out,"js/app_core.js");let source=fs.readFileSync(app,"utf8");
const needle='<p class="mb-6">${copy[2]}</p>';
assert.equal(source.split(needle).length,2,"Maintenance link insertion anchor changed");
source=source.replace(needle,needle+'<p class="mb-4"><a class="font-bold underline text-[#1e3a2c]" href="auth-dev.html">${({pt:"Acessar homologação de login",en:"Open login testing",es:"Acceder a la prueba de inicio de sesión"})[app.lang]||"Acessar homologação de login"}</a></p>');
fs.writeFileSync(app,source);
const csp="default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; connect-src 'self' "+u.origin+"; script-src 'self'; script-src-attr 'none'; style-src 'self'; img-src 'self' data:; font-src 'self'; frame-src 'none';";
fs.writeFileSync(path.join(out,"_headers"),"/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n  Cache-Control: no-store\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Frame-Options: DENY\n/auth-dev\n  Content-Security-Policy: "+csp+"\n/auth-dev.html\n  Content-Security-Policy: "+csp+"\n");
assert.ok(!fs.existsSync(path.join(prod,"auth-dev.html")),"Production distribution must remain suspended");
console.log("LCM_AUTH_PREVIEW_READY "+mode);
