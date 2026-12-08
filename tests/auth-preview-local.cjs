// Actual Auth and MFA against ephemeral Supabase, never hosted DEV/PROD.
const assert=require("node:assert/strict"),{randomUUID,randomBytes,createHmac}=require("node:crypto");
const {createClient}=require("@supabase/supabase-js"),{chromium,webkit}=require("playwright");
const url=process.env.API_URL||process.env.SUPABASE_URL,pub=process.env.PUBLISHABLE_KEY||process.env.ANON_KEY,service=process.env.SERVICE_ROLE_KEY||process.env.SECRET_KEY;
assert.equal(new URL(url).origin,"http://127.0.0.1:54321");assert.ok(pub&&service);
const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const ok=(r,label)=>{if(r.error)throw Error(label+": "+(r.error.code||r.error.status||"rejected"));return r.data;};
const accounts=[];
async function make(role,active=true,profile=true){const email=role+"-"+randomUUID()+"@example.invalid",password=randomBytes(24).toString("hex")+"aA!1";const {user}=ok(await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{role:"administrator"}}),"create synthetic");accounts.push(user.id);if(profile)ok(await admin.from("lcm_profiles").insert({user_id:user.id,display_name:"Synthetic "+role,role,domain_id:role==="administrator"?null:1,active}),"insert profile");return {email,password};}
function totp(secret){let n=0,b=0;const bytes=[];for(const c of secret.toUpperCase().replace(/=+$/,"")){const v="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c);assert.ok(v>=0);n=(n<<5)|v;b+=5;if(b>=8){b-=8;bytes.push((n>>>b)&255);}}const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const digest=createHmac("sha1",Buffer.from(bytes)).update(counter).digest(),i=digest[digest.length-1]&15;return String((digest.readUInt32BE(i)&0x7fffffff)%1000000).padStart(6,"0");}
async function login(page,account){await page.goto("http://127.0.0.1:4173/auth-dev.html");await page.locator("#email").fill(account.email);await page.locator("#password").fill(account.password);await page.locator("#login button[type=submit], #login button:not([type])").click();}
async function visible(page,id){await page.locator("#"+id).waitFor({state:"visible",timeout:30000});}
async function main(){
 const researcher=await make("researcher"),administrator=await make("administrator"),disabled=await make("researcher",false),unapproved=await make("researcher",true,false);
 for(const [name,engine,viewport] of [["chromium-desktop",chromium,{width:1280,height:900}],["webkit-mobile",webkit,{width:390,height:844}]]){
  const browser=await engine.launch();
  try{
   const page=await browser.newPage({viewport});
   let stage="initial response";
   page.on("pageerror",()=>console.log("UI_DIAGNOSTIC unhandled_page_error"));
   try{
   const response=await page.goto("http://127.0.0.1:4173/auth-dev.html");
   assert.ok(response.headers()["content-security-policy"].includes("script-src 'self'"));
   stage="researcher";await login(page,researcher);await visible(page,"authorized");assert.equal(await page.locator("#admin-profiles").isVisible(),false);assert.equal(await page.locator("#admin-invite").isVisible(),false);assert.equal(await page.evaluate(()=>localStorage.length),0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.locator("#logout").click();await visible(page,"login");
   console.log("PASS "+name+" researcher login, role isolation, no browser persistence, logout and width");
   for(const [label,account] of [["inactive",disabled],["unapproved",unapproved]]){stage=label;await login(page,account);await page.locator("#status").filter({hasText:"Acesso não autorizado"}).waitFor({timeout:30000});assert.equal(await page.locator("#authorized").isVisible(),false);console.log("PASS "+name+" "+label+" denied");}
   if(name==="chromium-desktop"){
    stage="administrator TOTP";await login(page,administrator);await visible(page,"enroll");await page.locator("#start-mfa").click();await visible(page,"challenge");const secret=(await page.locator("#secret").textContent()).split(": ").at(-1);
    await page.locator("#code").fill(totp(secret));await page.locator("#challenge button").click();await visible(page,"authorized");await visible(page,"admin-profiles");assert.equal(await page.locator("#admin-invite").isVisible(),false);await page.locator("#profiles-refresh").click();await page.locator("#profiles-list li").first().waitFor({timeout:30000});await page.locator("#logout").click();await visible(page,"login");console.log("PASS "+name+" administrator real TOTP, profiles and logout; invites disabled");
   }
   await page.close();
   }catch{console.error("UI_DIAGNOSTIC "+name+" stage="+stage);throw Error("Browser stage failed");}
  }catch{throw Error("Browser authentication check failed: "+name);}
  finally{await browser.close();}
 }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
