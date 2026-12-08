// Actual Auth and MFA against ephemeral Supabase, never hosted DEV/PROD.
const assert=require("node:assert/strict"),{randomUUID,randomBytes,createHmac}=require("node:crypto");
const {createClient}=require("@supabase/supabase-js"),{chromium,webkit}=require("playwright");
const url=process.env.API_URL||process.env.SUPABASE_URL,pub=process.env.PUBLISHABLE_KEY||process.env.ANON_KEY,service=process.env.SERVICE_ROLE_KEY||process.env.SECRET_KEY;
assert.equal(new URL(url).origin,"http://127.0.0.1:54321");assert.ok(pub&&service);
const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const ok=(r,label)=>{if(r.error)throw Error(label+": "+(r.error.code||r.error.status||"rejected"));return r.data;};
const accounts=[];
const fresh=()=>createClient(url,pub,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const origin="http://127.0.0.1:4173",callback=origin+"/auth-dev.html";
const mail=process.env.MAILPIT_URL||process.env.INBUCKET_URL||"http://127.0.0.1:54324";
assert.ok(["127.0.0.1","localhost"].includes(new URL(mail).hostname)&&new URL(mail).protocol==="http:","Local mail sink required");
async function make(role,active=true,profile=true){const email=role+"-"+randomUUID()+"@example.invalid",password=randomBytes(24).toString("hex")+"aA!1";const {user}=ok(await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{role:"administrator"}}),"create synthetic");accounts.push(user.id);if(profile)ok(await admin.from("lcm_profiles").insert({user_id:user.id,display_name:"Synthetic "+role,role,domain_id:role==="administrator"?null:1,active}),"insert profile");return {email,password,id:user.id};}
function totp(secret){let n=0,b=0;const bytes=[];for(const c of secret.toUpperCase().replace(/=+$/,"")){const v="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c);assert.ok(v>=0);n=(n<<5)|v;b+=5;if(b>=8){b-=8;bytes.push((n>>>b)&255);}}const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const digest=createHmac("sha1",Buffer.from(bytes)).update(counter).digest(),i=digest[digest.length-1]&15;return String((digest.readUInt32BE(i)&0x7fffffff)%1000000).padStart(6,"0");}
async function login(page,account){await page.goto("http://127.0.0.1:4173/auth-dev.html");await page.locator("#email").fill(account.email);await page.locator("#password").fill(account.password);await page.locator("#login button[type=submit], #login button:not([type])").click();}
async function visible(page,id){await page.locator("#"+id).waitFor({state:"visible",timeout:30000});}
async function mailLink(email,type){
 for(let i=0;i<30;i++){
  const list=await fetch(mail+"/api/v1/messages");
  if(list.ok){
   const msg=(await list.json()).messages?.find(m=>m.To?.some(t=>t.Address===email));
   if(msg?.ID){
    const r=await fetch(mail+"/view/"+encodeURIComponent(msg.ID)+".html");assert.ok(r.ok,"Local message unavailable");
    const links=[...(await r.text()).matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map(m=>m[1].replace(/&amp;|&#38;/g,"&"));
    const link=links.find(v=>{try{const u=new URL(v);return u.origin===new URL(url).origin&&u.pathname==="/auth/v1/verify"&&u.searchParams.get("type")===type&&u.searchParams.get("redirect_to")===callback;}catch{return false;}});
    if(link)return link;
   }
  }
  await new Promise(r=>setTimeout(r,500));
 }
 throw Error("Expected local "+type+" mail not found");
}
async function completeMail(page,email,type,oldPassword){
 const link=await mailLink(email,type);await page.goto(link);await visible(page,"setup");
 assert.equal(await page.locator("#authorized").isVisible(),false);
 assert.equal(await page.evaluate(()=>location.hash.includes("access_token")),false);
 const password=randomBytes(24).toString("hex")+"aA!1";
 await page.locator("#new-password").fill(password);await page.locator("#setup button").click();await visible(page,"login");
 if(oldPassword){const old=await fresh().auth.signInWithPassword({email,password:oldPassword});assert.equal(old.error?.code,"invalid_credentials");}
 await login(page,{email,password});await visible(page,"authorized");await page.locator("#logout").click();await visible(page,"login");
 console.log("PASS real local "+type+" mail link, password setup and authorized login");
}
async function main(){
 const researcher=await make("researcher"),administrator=await make("administrator"),disabled=await make("researcher",false),unapproved=await make("researcher",true,false),coordinator=await make("coordinator");
 for(const [name,engine,viewport] of [["chromium-desktop",chromium,{width:1280,height:900}],["webkit-mobile",webkit,{width:390,height:844}]]){
  const browser=await engine.launch();
  try{
   const page=await browser.newPage({viewport});
   let stage="initial response";
   page.on("pageerror",()=>console.log("UI_DIAGNOSTIC unhandled_page_error"));
   try{
   const response=await page.goto("http://127.0.0.1:4173/auth-dev.html");
   assert.ok(response.headers()["content-security-policy"].includes("script-src 'self'"));
   stage="language selection";
   await page.locator("#auth-language").selectOption("en");assert.equal(await page.locator("#heading").textContent(),"Institutional access");assert.equal(await page.locator("#recover").textContent(),"Forgot my password");
   await page.locator("#auth-language").selectOption("es");assert.equal(await page.locator("#heading").textContent(),"Acceso institucional");assert.equal(await page.locator("#recover").textContent(),"Olvidé mi contraseña");
   await page.locator("#auth-language").selectOption("pt");assert.equal(await page.locator("#heading").textContent(),"Acesso institucional");
   console.log("PASS "+name+" Portuguese, English and Spanish controls");
   stage="researcher";await login(page,researcher);await visible(page,"authorized");assert.equal(await page.locator("#admin-profiles").isVisible(),false);assert.equal(await page.locator("#admin-invite").isVisible(),false);assert.equal(await page.evaluate(()=>localStorage.length),0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.locator("#logout").click();await visible(page,"login");
   console.log("PASS "+name+" researcher login, role isolation, no browser persistence, logout and width");
   for(const [label,account] of [["inactive",disabled],["unapproved",unapproved]]){stage=label;await login(page,account);await page.locator("#status").filter({hasText:"Acesso não autorizado"}).waitFor({timeout:30000});assert.equal(await page.locator("#authorized").isVisible(),false);console.log("PASS "+name+" "+label+" denied");}
   if(name==="chromium-desktop"){
    stage="administrator TOTP";await login(page,administrator);await visible(page,"enroll");await page.locator("#start-mfa").click();await visible(page,"challenge");const secret=(await page.locator("#secret").textContent()).split(": ").at(-1);
    await page.locator("#code").fill(totp(secret));await page.locator("#challenge button").click();await visible(page,"authorized");await visible(page,"admin-profiles");await visible(page,"admin-invite");assert.equal(await page.locator("#optional-mfa").isVisible(),false);await page.locator("#profiles-refresh").click();await page.locator("#profiles-list li").first().waitFor({timeout:30000});
    stage="profile mutation and stale session";
    const stale=fresh();ok(await stale.auth.signInWithPassword({email:coordinator.email,password:coordinator.password}),"coordinator login");
    const disabledPage=await browser.newPage({viewport}),stalePage=await browser.newPage({viewport});
    await login(disabledPage,coordinator);await visible(disabledPage,"authorized");
    await login(stalePage,coordinator);await visible(stalePage,"authorized");
    const row=page.locator("#profiles-list li").filter({hasText:"Synthetic coordinator"});await row.waitFor({state:"visible"});
    page.on("dialog",d=>d.accept());
    await row.getByRole("button",{name:"Desativar acesso",exact:true}).click();
    await row.getByRole("button",{name:"Reativar acesso",exact:true}).waitFor({timeout:30000});
    assert.equal(ok(await stale.rpc("lcm_access_context"),"disabled coordinator").length,0);
    await disabledPage.locator("#revalidate").click();await disabledPage.locator("#status").filter({hasText:"Acesso não autorizado"}).waitFor({timeout:30000});assert.equal(await disabledPage.locator("#authorized").isVisible(),false);await disabledPage.close();
    await row.getByRole("button",{name:"Reativar acesso",exact:true}).click();
    await row.getByRole("button",{name:"Desativar acesso",exact:true}).waitFor({timeout:30000});
    assert.equal(ok(await stale.rpc("lcm_access_context"),"reactivated stale coordinator").length,0);
    await stalePage.locator("#revalidate").click();await stalePage.locator("#status").filter({hasText:"Acesso não autorizado"}).waitFor({timeout:30000});assert.equal(await stalePage.locator("#authorized").isVisible(),false);
    await login(stalePage,coordinator);await visible(stalePage,"authorized");await stalePage.locator("#logout").click();await visible(stalePage,"login");await stalePage.close();
    console.log("PASS browser revalidation denies disabled and pre-reactivation sessions; fresh login succeeds");
    const cNew=fresh();ok(await cNew.auth.signInWithPassword({email:coordinator.email,password:coordinator.password}),"new coordinator login");assert.equal(ok(await cNew.rpc("lcm_access_context"),"new coordinator context").length,1);await cNew.auth.signOut();
    console.log("PASS profile disable/reactivate through UI, stale session denied and new login allowed");
    stage="browser invitation through real local handler";
    const {createInviteHandler}=await import("../supabase/functions/lcm-invite/handler.mjs");
    const {createInviteAdapters}=await import("../supabase/functions/lcm-invite/adapter.mjs");
    const invitedEmail="invite-"+randomUUID()+"@example.invalid";
    const handler=createInviteHandler({origin,allowedRecipient:invitedEmail,...createInviteAdapters({createClient,url,publicKey:pub,serviceKey:service,origin})});
    // Route only the local Edge endpoint through the real Node handler; Auth/SQL/mail remain real.
    let posts=0;
    await page.route(url+"/functions/v1/lcm-invite",async route=>{
     const req=route.request();const method=req.method(),headers=await req.allHeaders();
     if(method==="POST")posts++;
     const response=await handler(new Request(req.url(),{method,headers,...(method==="POST"?{body:req.postData()}: {})}));
     await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    });
    await page.locator("#invite-name").fill("Synthetic invited");
    await page.locator("#invite-email").fill("not-approved@example.invalid");
    await page.locator("#invite-submit").click();
    await page.locator("#invite-status").filter({hasText:"Destinatário não autorizado"}).waitFor();
    await page.locator("#invite-email").fill(invitedEmail);
    await page.locator("#invite-submit").click();
    await page.locator("#invite-status").filter({hasText:"Convite enviado e perfil cadastrado"}).waitFor({timeout:30000});
    assert.equal(posts,2);
    const rows=ok(await admin.from("lcm_invite_attempts").select("status,actor_session_id").eq("actor_id",administrator.id).eq("status","completed"),"invitation audit");
    assert.equal(rows.length,1);assert.ok(rows[0].actor_session_id,"Invitation bound to verified session");
    await page.locator("#profiles-list li").filter({hasText:"Synthetic invited"}).waitFor();
    await page.locator("#auth-language").selectOption("en");assert.equal(await page.locator("#invite-status").textContent(),"Invitation sent and profile registered.");assert.equal(await page.locator("#profiles-list li").filter({hasText:"Synthetic invited"}).getByRole("button",{name:"Disable access"}).count(),1);
    await page.locator("#auth-language").selectOption("es");assert.equal(await page.locator("#invite-status").textContent(),"Invitación enviada y perfil registrado.");
    await page.locator("#auth-language").selectOption("pt");
    console.log("PASS real browser invitation form, recipient restriction, audit session, refreshed list and translated dynamic status");
    await page.locator("#logout").click();await visible(page,"login");
    stage="invite mail link";await completeMail(page,invitedEmail,"invite");
    stage="recovery mail link";
    const recovery=await make("researcher");await page.locator("#email").fill(recovery.email);await page.locator("#recover").click();await page.locator("#status").filter({hasText:"Se o endereço estiver autorizado"}).waitFor({timeout:30000});await completeMail(page,recovery.email,"recovery",recovery.password);
    console.log("PASS "+name+" administrator real TOTP, profiles and logout; controlled UI invites");
   }
   await page.close();
   }catch{console.error("UI_DIAGNOSTIC "+name+" stage="+stage);throw Error("Browser stage failed");}
  }catch{throw Error("Browser authentication check failed: "+name);}
  finally{await browser.close();}
 }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
