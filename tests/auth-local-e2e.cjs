// Integration with the isolated Supabase stack, never a hosted project.
const assert=require("node:assert/strict"),{randomUUID,randomBytes,createHmac}=require("node:crypto");
const {createClient}=require("@supabase/supabase-js"),{chromium,webkit}=require("playwright");
const {createAuthController}=require("../js/lcm-auth.js");
const url=process.env.API_URL||process.env.SUPABASE_URL,pub=process.env.PUBLISHABLE_KEY||process.env.ANON_KEY,service=process.env.SERVICE_ROLE_KEY||process.env.SECRET_KEY;
const mail=process.env.MAILPIT_URL||process.env.INBUCKET_URL||"http://127.0.0.1:54324";
const local=s=>{const u=new URL(s);return ["localhost","127.0.0.1","[::1]"].includes(u.hostname)&&u.protocol==="http:";};
assert.ok(url&&local(url)&&local(mail)&&pub&&service,"Local configuration required");
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}},admin=createClient(url,service,opts),fresh=()=>createClient(url,pub,opts);
const accounts=[],clients=[],suffix=randomUUID(),pw=()=>randomBytes(24).toString("hex")+"aA!1";
const ok=(r,label)=>{if(r.error)throw Error(label+": "+(r.error.code||r.error.status||"rejected"));return r.data;},pass=s=>console.log("PASS "+s);
function totp(secret){let n=0,b=0;const bytes=[];for(const c of secret.toUpperCase().replace(/=+$/,"")){const v="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c);assert.ok(v>=0);n=(n<<5)|v;b+=5;if(b>=8){b-=8;bytes.push((n>>>b)&255);}}const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const digest=createHmac("sha1",Buffer.from(bytes)).update(counter).digest(),i=digest[digest.length-1]&15;return String((digest.readUInt32BE(i)&0x7fffffff)%1000000).padStart(6,"0");}
async function make(role,active=true,profile=true){const email=role+"-"+accounts.length+"-"+suffix+"@example.invalid",password=pw();const {user}=ok(await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{role:"administrator"}}),"create test user");accounts.push(user.id);if(profile)ok(await admin.from("lcm_profiles").insert({user_id:user.id,display_name:"Synthetic "+role,role,domain_id:role==="administrator"?null:1,active}),"profile");return {email,password,id:user.id};}
function ctrl(){const client=fresh();clients.push(client);return {client,a:createAuthController(client,()=>{},d=>console.log("AUTH_DIAGNOSTIC "+d.stage+" "+d.code))};}
async function mailContains(email){for(let i=0;i<20;i++){const r=await fetch(mail+"/api/v1/messages");if(r.ok){const d=await r.json();if(d.messages?.some(m=>m.To?.some(t=>t.Address===email)))return true;}await new Promise(r=>setTimeout(r,500));}return false;}
async function mailLink(email,type){
 const listing=await fetch(mail+"/api/v1/messages");
 assert.ok(listing.ok,"Mail listing unavailable");
 const msg=(await listing.json()).messages?.find(m=>m.To?.some(t=>t.Address===email));
 assert.ok(msg?.ID,"Mail message missing");
 const res=await fetch(mail+"/view/"+encodeURIComponent(msg.ID)+".html");
 assert.ok(res.ok,"Mail HTML unavailable");
 const body=await res.text();
 const links=[...body.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map(m=>m[1].replace(/&amp;|&#38;/g,"&"));
 const link=links.find(v=>{try{const u=new URL(v);return local(u.href)&&u.origin===new URL(url).origin&&u.pathname==="/auth/v1/verify"&&u.searchParams.get("type")===type&&u.searchParams.get("redirect_to")==="http://127.0.0.1:4173/auth-dev.html";}catch{return false;}});
 if(!link)throw Error("Expected local Auth verification link missing");
 return link;
}
async function completeMailFlow(email,type,oldPassword){
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  await page.route("**/js/auth-dev-config.js",route=>route.fulfill({contentType:"application/javascript",body:"window.LCM_DEV_AUTH="+JSON.stringify({url,publishableKey:pub,environment:"local-test"})+";"}));
  const link=await mailLink(email,type);
  await page.goto(link);
  await page.getByLabel("Nova senha (mínimo de 12 caracteres)",{exact:true}).waitFor({state:"visible",timeout:30000});
  assert.equal(await page.getByRole("heading",{name:"Acesso validado",exact:true}).isVisible(),false);
  assert.equal(await page.evaluate(()=>location.hash.includes("access_token")),false);
  const nextPassword=pw();
  await page.getByLabel("Nova senha (mínimo de 12 caracteres)",{exact:true}).fill(nextPassword);
  await page.getByRole("button",{name:"Definir senha",exact:true}).click();
  await page.getByRole("button",{name:"Entrar",exact:true}).waitFor({state:"visible",timeout:30000});
  if(oldPassword){const old=await fresh().auth.signInWithPassword({email,password:oldPassword});assert.equal(old.error?.code,"invalid_credentials");}
  const verified=ctrl();await verified.a.login(email,nextPassword);assert.equal(verified.a.state.phase,"authorized");assert.equal(verified.a.state.profile.role,"researcher");
  await verified.a.logout();
  pass("real mail link "+type+" password setup and authorized login");
 }catch{throw Error("Local mail verification flow failed: "+type);}
 finally{await browser.close();}
}
async function run(){
 const {createInviteHandler}=await import("../supabase/functions/lcm-invite/handler.mjs");
 const {createInviteAdapters}=await import("../supabase/functions/lcm-invite/adapter.mjs");
 const origin="http://127.0.0.1:4173";
 const handler=createInviteHandler({origin,...createInviteAdapters({createClient,url,publicKey:pub,serviceKey:service,origin,onInvited:id=>accounts.push(id)})});
 const invoke=(token,body)=>handler(new Request(origin+"/invite",{method:"POST",headers:{origin,authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify(body)}));
 const token=async client=>ok(await client.auth.getSession(),"session").session.access_token;
 const signup=await fresh().auth.signUp({email:"blocked-"+suffix+"@example.invalid",password:pw()});assert.equal(signup.error?.code,"signup_disabled","Public signup must be blocked specifically by signup policy, not a disabled provider");pass("public signup disabled");
 const researcher=await make("researcher"),coordinator=await make("coordinator"),administrator=await make("administrator"),disabled=await make("researcher",false),unapproved=await make("researcher",true,false);
 {
 const retry=await make("researcher");const first=ctrl();await first.a.login(retry.email,retry.password);assert.equal(first.a.state.phase,"authorized");await first.a.startMfa();assert.equal(first.a.state.phase,"challenge");const oldId=first.a.state.factorId;await first.a.logout();const second=ctrl();await second.a.login(retry.email,retry.password);await second.a.startMfa();assert.equal(second.a.state.phase,"challenge");assert.notEqual(second.a.state.factorId,oldId);const remaining=ok(await second.client.auth.mfa.listFactors(),"restart factors");assert.equal(remaining.all.some(f=>f.id===oldId),false);await second.a.verify(totp(second.a.state.secret));assert.equal(second.a.state.phase,"authorized");await second.a.logout();pass("abandoned MFA enrollment safely restarted");
 }

 const bad=ctrl();const invalid=await bad.client.auth.signInWithPassword({email:researcher.email,password:"wrong"});assert.equal(invalid.error?.code,"invalid_credentials","Wrong password must be rejected specifically as invalid credentials");await bad.a.login(researcher.email,"wrong");assert.equal(bad.a.state.phase,"login");pass("invalid password denied");
 const r=ctrl();
 await r.a.login(researcher.email,researcher.password);assert.equal(r.a.state.phase,"authorized","Valid login failed; see AUTH_DIAGNOSTIC stages");assert.equal(r.a.state.profile.role,"researcher");pass("real identity/profile; metadata cannot elevate role");
 const visible=ok(await r.client.from("lcm_profiles").select("user_id"),"researcher read");assert.deepEqual(visible.map(x=>x.user_id),[researcher.id]);assert.ok((await r.client.from("lcm_profiles").update({role:"administrator"}).eq("user_id",researcher.id)).error);pass("RLS read and write isolation");
 for(const u of [disabled,unapproved]){const b=ctrl();await b.a.login(u.email,u.password);assert.equal(b.a.state.phase,"login");assert.equal(b.a.state.profile,null);}pass("disabled and unapproved accounts denied");
 const c=ctrl();await c.a.login(coordinator.email,coordinator.password);assert.equal(c.a.state.profile.role,"coordinator");pass("coordinator access");
 const a=ctrl();await a.a.login(administrator.email,administrator.password);assert.equal(a.a.state.phase,"enroll");assert.equal(ok(await a.client.from("lcm_profiles").select("user_id"),"AAL1 read").length,1);pass("admin AAL1 restricted");
 const mutate=(client,id,active)=>client.rpc("lcm_set_profile_active",{p_subject:id,p_active:active});
 for(const userClient of [a.client,r.client,c.client,fresh()])assert.ok((await mutate(userClient,coordinator.id,false)).error);pass("status mutation denies anonymous, researcher, coordinator and admin AAL1");
 const inviteBody={email:"service-"+suffix+"@example.invalid",displayName:"Synthetic invited researcher",role:"researcher",domainId:1};
 assert.equal((await invoke(await token(a.client),inviteBody)).status,403);assert.equal((await invoke(await token(r.client),inviteBody)).status,403);assert.equal((await invoke(await token(c.client),inviteBody)).status,403);assert.equal((await invoke("invalid",inviteBody)).status,403);pass("real server adapter blocks AAL1, researcher, coordinator and invalid token");
 await a.a.startMfa();assert.equal(a.a.state.phase,"challenge");const adminSecret=a.a.state.secret;await a.a.verify(totp(adminSecret));assert.equal(a.a.state.phase,"authorized");assert.ok(ok(await a.client.from("lcm_profiles").select("user_id"),"AAL2 read").length>=4);pass("real TOTP and admin AAL2");
 assert.equal(ok(await a.client.rpc("lcm_admin_session_valid"),"admin session"),true);assert.ok((await mutate(a.client,administrator.id,false)).error);assert.ok((await a.client.from("lcm_profiles").update({active:false}).eq("user_id",coordinator.id)).error);pass("admin cannot disable self or directly update table");
 assert.equal(ok(await mutate(a.client,coordinator.id,false),"deactivate coordinator"),true);assert.equal(ok(await c.client.rpc("lcm_access_context"),"disabled coordinator").length,0);assert.equal(ok(await mutate(a.client,coordinator.id,true),"reactivate coordinator"),true);assert.equal(ok(await mutate(a.client,coordinator.id,true),"idempotent"),false);const changes=ok(await a.client.from("lcm_access_audit").select("actor_id,subject_id,previous_active,new_active").eq("subject_id",coordinator.id).eq("action","UPDATE"),"profile audit");assert.ok(changes.some(x=>x.actor_id===administrator.id&&x.previous_active===true&&x.new_active===false));assert.ok(changes.some(x=>x.actor_id===administrator.id&&x.previous_active===false&&x.new_active===true));pass("profile activation and deactivation recorded with verified actor");
 assert.equal(ok(await c.client.rpc("lcm_access_context"),"old session after reactivation").length,0);const refreshed=await c.client.auth.refreshSession();if(!refreshed.error)assert.equal(ok(await c.client.rpc("lcm_access_context"),"refreshed stale session").length,0);const cNew=ctrl();await cNew.a.login(coordinator.email,coordinator.password);assert.equal(cNew.a.state.phase,"authorized");pass("reactivation requires new login; old and refreshed tokens denied");
 assert.equal((await invoke(await token(a.client),{...inviteBody,role:"administrator"})).status,400);
 const invited=await invoke(await token(a.client),inviteBody);assert.equal(invited.status,201);assert.equal((await invited.json()).code,"invitation_created");assert.ok(await mailContains(inviteBody.email));const invitedId=accounts[accounts.length-1];const p=ok(await admin.from("lcm_profiles").select("role,domain_id,active").eq("user_id",invitedId).single(),"invited profile");assert.deepEqual(p,{role:"researcher",domain_id:1,active:true});pass("real server adapter creates invited account and profile, no administrator escalation");
 const audit=ok(await a.client.from("lcm_invite_attempts").select("actor_id,subject_id,status"),"admin invite audit");assert.ok(audit.some(x=>x.actor_id===administrator.id&&x.subject_id===invitedId&&x.status==="completed"));assert.equal(ok(await r.client.from("lcm_invite_attempts").select("id"),"researcher audit").length,0);pass("invite audit identifies verified administrator and is private");
 const second=await make("researcher");assert.ok((await admin.from("lcm_profiles").update({role:"administrator"}).eq("user_id",second.id)).error);pass("database blocks second administrator");
 for(let i=0;i<4;i++)assert.ok(ok(await admin.rpc("lcm_reserve_invite",{p_actor:administrator.id}),"reserve rate test"));assert.equal(ok(await admin.rpc("lcm_reserve_invite",{p_actor:administrator.id}),"rate limit"),null);assert.equal((await invoke(await token(a.client),{...inviteBody,email:"limited-"+suffix+"@example.invalid"})).status,429);pass("database rate limit prevents further invitation");
 await r.a.startMfa();assert.equal(r.a.state.phase,"challenge");await r.a.verify(totp(r.a.state.secret));assert.equal(r.a.state.phase,"authorized");pass("optional researcher MFA");
 ok(await admin.from("lcm_profiles").update({active:false}).eq("user_id",researcher.id),"revoke");assert.equal(ok(await r.client.rpc("lcm_access_context"),"revocation").length,0);await r.a.resolve();assert.equal(r.a.state.phase,"login");pass("revocation with existing session");
 const oldAdminToken=await token(a.client);await a.a.logout();const stale=createClient(url,pub,{...opts,global:{headers:{Authorization:"Bearer "+oldAdminToken}}});const rejected=await mutate(stale,coordinator.id,false);assert.ok(rejected.error);pass("signed-out admin token denied for mutation");assert.equal(ok(await stale.from("lcm_access_audit").select("id"),"stale admin audit").length,0);assert.equal(ok(await stale.from("lcm_profiles").select("user_id"),"stale admin profiles").length,0);pass("signed-out administrator cannot read profiles or audit");assert.equal(a.a.state.profile,null);assert.equal(ok(await a.client.auth.getSession(),"logout").session,null);pass("logout clears session");
 const inviteEmail="invite-"+suffix+"@example.invalid";const inv=ok(await admin.auth.admin.inviteUserByEmail(inviteEmail,{redirectTo:"http://127.0.0.1:4173/auth-dev.html"}),"invite");accounts.push(inv.user.id);assert.ok(await mailContains(inviteEmail),"Invite missing from local mail sink");pass("admin invitation captured by local Mailpit");
 const u=await make("researcher");ok(await fresh().auth.resetPasswordForEmail(u.email,{redirectTo:"http://127.0.0.1:4173/auth-dev.html"}),"recovery");assert.ok(await mailContains(u.email),"Recovery missing from local mail sink");pass("recovery email captured by Mailpit");
 for(const [name,engine,viewport] of [["desktop",chromium,{width:1440,height:900}],["mobile",webkit,{width:390,height:844}]]){const browser=await engine.launch();try{const page=await browser.newPage({viewport});await page.route("**/js/auth-dev-config.js",route=>route.fulfill({contentType:"application/javascript",body:"window.LCM_DEV_AUTH="+JSON.stringify({url,publishableKey:pub,environment:"local-test"})+";"}));await page.goto("http://127.0.0.1:4173/auth-dev.html");await page.getByLabel("E-mail",{exact:true}).fill(u.email);await page.getByLabel("Senha",{exact:true}).fill(u.password);await page.getByRole("button",{name:"Entrar",exact:true}).click();await page.getByText("Acesso validado",{exact:true}).waitFor({state:"visible",timeout:30000});assert.equal(await page.locator("#admin-invite").isVisible(),false);assert.equal(await page.locator("#admin-profiles").isVisible(),false);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.getByRole("button",{name:"Encerrar sessão",exact:true}).click();await page.getByRole("button",{name:"Entrar",exact:true}).waitFor({state:"visible"});pass("real browser login/logout "+name);
   await page.goto("http://127.0.0.1:4173/index.html");await page.getByText("Bem-vindo",{exact:true}).waitFor({state:"visible"});const toggle=page.locator("#lcm-menu-toggle");if(await toggle.isVisible())await toggle.click();await page.getByRole("button",{name:"Área do Pesquisador",exact:true}).click();await page.getByPlaceholder("E-mail").fill(u.email);await page.getByPlaceholder("Senha").fill(u.password);await page.getByRole("button",{name:"Entrar",exact:true}).click();await page.getByText("Painel Acadêmico LCM",{exact:true}).waitFor({state:"visible",timeout:30000});await page.getByRole("button",{name:"Sair",exact:true}).click();await page.getByText("Bem-vindo",{exact:true}).waitFor({state:"visible"});pass("real integrated portal login/logout "+name);
   // Administrative browser uses the same actual Auth session; no credential mocks.
   if(await toggle.isVisible())await toggle.click();
   await page.getByRole("button",{name:"Área do Pesquisador",exact:true}).click();
   await page.getByPlaceholder("E-mail").fill(administrator.email);
   await page.getByPlaceholder("Senha").fill(administrator.password);
   await page.getByRole("button",{name:"Entrar",exact:true}).click();
   await page.getByLabel("Código de seis dígitos").waitFor({state:"visible",timeout:30000});
   assert.equal(await page.getByRole("button",{name:"Gestão administrativa",exact:true}).count(),0);
   await page.getByLabel("Código de seis dígitos").fill(totp(adminSecret));
   await page.getByRole("button",{name:"Verificar código",exact:true}).click();
   await page.getByRole("button",{name:"Gestão administrativa",exact:true}).click({timeout:30000});
   await page.getByRole("heading",{name:"Administração LCM",exact:true}).waitFor({state:"visible"});
   const row=page.locator("li").filter({has:page.getByText("Synthetic coordinator",{exact:true})});
   await row.getByRole("button",{name:"Desativar acesso",exact:true}).waitFor({state:"visible"});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.equal(await page.getByRole("button",{name:"Anterior",exact:true}).isDisabled(),true);
   page.once("dialog",d=>d.accept());
   const mutationRequest=page.waitForRequest(req=>{const dest=new URL(req.url());return dest.origin===new URL(url).origin&&dest.pathname==="/rest/v1/rpc/lcm_set_profile_active"&&req.method()==="POST";});
   await row.getByRole("button",{name:"Desativar acesso",exact:true}).click();
   const browserAuthorization=(await mutationRequest).headers().authorization;assert.ok(browserAuthorization?.startsWith("Bearer "),"browser administrative session missing");
   const browserAudit=createClient(url,pub,{...opts,global:{headers:{Authorization:browserAuthorization}}});
   await row.getByRole("button",{name:"Reativar acesso",exact:true}).waitFor({state:"visible",timeout:30000});
   assert.equal(ok(await admin.from("lcm_profiles").select("active").eq("user_id",coordinator.id).single(),"browser deactivation").active,false);
   page.once("dialog",d=>d.accept());
   await row.getByRole("button",{name:"Reativar acesso",exact:true}).click();
   await row.getByRole("button",{name:"Desativar acesso",exact:true}).waitFor({state:"visible",timeout:30000});
   assert.equal(ok(await admin.from("lcm_profiles").select("active").eq("user_id",coordinator.id).single(),"browser reactivation").active,true);
   const auditRows=ok(await browserAudit.from("lcm_access_audit").select("actor_id,subject_id,previous_active,new_active").eq("subject_id",coordinator.id).eq("action","UPDATE").order("id",{ascending:false}).limit(2),"browser audit");assert.equal(auditRows.length,2);
   assert.deepEqual(auditRows.map(x=>[x.actor_id,x.previous_active,x.new_active]),[[administrator.id,false,true],[administrator.id,true,false]]);
   if(process.env.LCM_VISUAL_DIR){const fs=require("node:fs");fs.mkdirSync(process.env.LCM_VISUAL_DIR,{recursive:true});await page.screenshot({path:process.env.LCM_VISUAL_DIR+"/admin-"+name+".png",fullPage:true});}
   await page.getByRole("button",{name:"Voltar ao painel acadêmico",exact:true}).click();
   await page.getByRole("button",{name:"Gestão administrativa",exact:true}).click();
   await page.getByRole("heading",{name:"Administração LCM",exact:true}).waitFor({state:"visible"});
   await page.getByRole("button",{name:"Sair",exact:true}).click();
   await page.getByText("Bem-vindo",{exact:true}).waitFor({state:"visible"});
   pass("real integrated administration MFA and profile management "+name);}finally{await browser.close();}}
 await completeMailFlow(inviteBody.email,"invite");
 await completeMailFlow(u.email,"recovery",u.password);
}
(async()=>{try{await run();console.log("LOCAL_AUTH_E2E_PASS");}catch(e){console.error("LOCAL_AUTH_E2E_FAIL: "+e.message);process.exitCode=1;}finally{for(const c of clients)await c.auth.signOut({scope:"local"}).catch(()=>{});for(const id of accounts)await admin.auth.admin.deleteUser(id).catch(()=>{});}})();
