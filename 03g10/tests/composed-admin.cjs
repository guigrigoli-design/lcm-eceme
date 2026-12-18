"use strict";
// Inspect actual composed assets and exercise the real page/controller against a synthetic Auth facade.
// No request can reach a hosted service, no password or real credential is used.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{chromium}=require("playwright"),{TARGET,DEV}=require("../derive-prod.cjs");
const dir=path.resolve(process.argv[2]),assets=path.join(dir,"dist-admin-prod"),read=p=>fs.readFileSync(path.join(assets,p));
const config=JSON.parse(fs.readFileSync(path.join(dir,"wrangler.prod-admin.json")));
const receipt=JSON.parse(fs.readFileSync(path.join(dir,"composition-receipt.json")));
assert.equal(receipt.synthetic,true);assert.equal(receipt.publicationEnabled,false);assert.equal(config.name,TARGET.worker);assert.equal(config.assets.run_worker_first,true);assert.equal(config.preview_urls,false);assert(!config.routes&&!config.route&&!config.env&&!config.account_id);
const files=(d,p="")=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(d,e.name),p+e.name+"/"):[p+e.name]);
for(const p of files(assets)){assert(!/^(data_|private-|tools\/|api\/)/.test(p));if(/\.(js|html)$/.test(p)&&p!=="vendor/supabase.js"){let s=read(p).toString();assert(!s.includes(DEV.origin)&&!s.includes(DEV.authOrigin)&&!s.includes("BUILD_PLACEHOLDER_ONLY"),p);}}
const pageHtml=read("index.html").toString();assert.equal(pageHtml,read("auth-dev.html").toString());for(const [,resource] of pageHtml.matchAll(/(?:src|href)="([^"]+\.(?:js|css|png))"/g))assert(fs.existsSync(path.join(assets,resource)),resource);
assert(read("js/auth-dev-config.js").toString().includes('"profileWritesEnabled":false'));
assert(read("lcm-admin/dev-baseline.js").toString().includes(receipt.snapshotDigest));
assert.equal(JSON.parse(fs.readFileSync(path.join(dir,"private-server/snapshot.json"))).snapshotDigest,receipt.snapshotDigest);
const stub=`window.supabase={createClient(url,key,opts){
 if(url!==${JSON.stringify(TARGET.authOrigin)}||opts.auth.persistSession!==false||opts.auth.detectSessionInUrl!==false)throw Error("AUTH_CONFIG");
 window.syntheticClientCreated=true;
 const id="11111111-1111-4111-8111-111111111111",user={id,is_anonymous:false};let aal="aal1",listeners=[];
 const result=data=>({data,error:null}),auth={
 signInWithPassword:async()=>result({user}),getUser:async()=>result({user}),getSession:async()=>result({session:{access_token:"aaa.bbb.ccc",expires_at:Math.floor(Date.now()/1000)+3600,user}}),
 onAuthStateChange(fn){listeners.push(fn);return {data:{subscription:{unsubscribe(){}}}};},
 signOut:async()=>{for(const fn of listeners)fn("SIGNED_OUT",null);return result({});},
 mfa:{getAuthenticatorAssuranceLevel:async()=>result({currentLevel:aal,nextLevel:"aal2"}),listFactors:async()=>result({totp:[{id:"fixture-factor",status:"verified"}]}),challengeAndVerify:async()=>{aal="aal2";return result({});}}};
 const query={select:()=>query,in:()=>query,order:()=>query,limit:async()=>result([{user_id:id,display_name:"Perfil sintético",role:"researcher",domain_id:1,active:true}])};
 return {auth,from:()=>query,rpc:async name=>{if(name==="lcm_admin_session_valid")return result(aal==="aal2");if(name==="lcm_access_context")return result([{user_id:id,display_name:"Administrador sintético",role:"administrator",mfa_required:aal!=="aal2",access_granted:aal==="aal2"}]);throw Error("UNEXPECTED_RPC");}};
}};`;
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const context=await browser.newContext(),page=await context.newPage(),errors=[],external=[];
  page.on("pageerror",e=>errors.push(e.message));
  const wrong="https://wrong.example.invalid";
  await context.route("**/*",async route=>{
   const url=new URL(route.request().url());
   if(![TARGET.origin,wrong].includes(url.origin)){external.push(url.origin);return route.abort();}
   const p=url.pathname==="/"?"index.html":url.pathname.slice(1);
   if(p==="vendor/supabase.js")return route.fulfill({contentType:"application/javascript",body:stub});
   if(!files(assets).includes(p))return route.fulfill({status:404,body:""});
   const type=p.endsWith(".html")?"text/html":p.endsWith(".js")?"application/javascript":p.endsWith(".css")?"text/css":p.endsWith(".png")?"image/png":"text/plain";
   return route.fulfill({contentType:type,body:read(p)});
  });
  await page.goto(wrong+"/");assert.equal(await page.locator("#password").isDisabled(),true);assert.equal(await page.evaluate(()=>!!window.syntheticClientCreated),false);
  await page.goto(TARGET.origin+"/");
  assert.equal(await page.evaluate(()=>!!window.syntheticClientCreated),true);
  assert.equal(await page.locator("#institutional-admin").isHidden(),true);
  await page.locator("#email").fill("fixture@example.invalid");await page.locator("#password").fill("synthetic-not-a-real-password");
  await page.locator("#login button[type=submit], #login button:not([type])").first().click();
  await page.locator("#challenge").waitFor({state:"visible"});assert(await page.locator("#institutional-admin").isHidden());
  await page.locator("#code").fill("123456");await page.locator("#challenge button").click();
  await page.locator("#institutional-admin").waitFor({state:"visible"});
  assert(await page.locator("#admin-invite").isHidden());assert(await page.locator("#recover").isHidden());
  await page.locator("#profiles-refresh").click();await page.locator("#profiles-list li").waitFor();
  assert.equal(await page.locator("#profiles-list button").count(),0);
  await page.locator("#logout").click();await page.locator("#login").waitFor({state:"visible"});
  assert(await page.locator("#institutional-admin").isHidden());assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log("PROD_ADMIN_SNAPSHOT_DIGEST "+receipt.snapshotDigest);
  console.log("Actual private distribution: wrong origin denied; real login controller requires MFA; admin mount/logout; no profile writes, invites, callbacks, or browser persistence. Synthetic only.");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
