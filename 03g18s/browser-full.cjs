"use strict";
// Run real Chromium, real pinned SDK, page, styles and controller. All requests
// intercepted; upstream responses and Access assertion are fabricated only here.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const [root,q,operational]=process.argv.slice(2);assert(root&&q&&operational);
const {chromium}=require(path.join(operational,"node_modules/playwright"));
const {fixture,bearer,access,D,ORIGIN,AUTH,ROUTE,NOW}=require(path.join(q,"03g18q/fixture-18s.cjs"));
const {KEY}=require("./full-bundle.cjs");
const mime={".html":"text/html",".css":"text/css",".js":"text/javascript",".json":"application/json",".png":"image/png",".woff2":"font/woff2",".woff":"font/woff",".svg":"image/svg+xml"};
const uid=JSON.parse(Buffer.from(bearer().split(".")[1],"base64url")).sub;
const user={id:uid,aud:"authenticated",role:"authenticated",is_anonymous:false,email:"fixture@example.invalid",created_at:"2026-01-01T00:00:00Z",app_metadata:{provider:"email",providers:["email"]},user_metadata:{},factors:[]};
async function main(){
 const f=await fixture(),snapshot=JSON.parse(fs.readFileSync(path.join(root,"private-server/snapshot.json"))),{createWorker}=require(path.join(root,"tools/dev-worker/runtime.cjs")),worker=createWorker(snapshot),env={...f.env,LCM_DEV_SNAPSHOT_DIGEST:snapshot.snapshotDigest,LCM_DEV_PUBLICATION_MODE:"disabled"};
 const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:"block"}),page=await context.newPage(),errors=[],unexpected=[],authCalls=[],observations=[],snapshots=[];
 let role="administrator",active=true,delayed=false,release,observed,phase="initial";
 page.setDefaultTimeout(15000);
 page.on("pageerror",e=>errors.push(e.name));
 page.on("requestfailed",r=>{if(new URL(r.url()).origin===AUTH)errors.push({kind:"AUTH_REQUEST_FAILED",path:new URL(r.url()).pathname,method:r.method(),reason:r.failure()?.errorText??null});});
 const assets=path.join(root,"dist-auth-preview"),csp=fs.readFileSync(path.join(assets,"_headers"),"utf8").match(/Content-Security-Policy: ([^\n]+)/)[1];
 const resolve=async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname,verb=req.method();
  if(u.origin===AUTH){
   const headers={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info, x-supabase-api-version, prefer, accept-profile, content-profile, range","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Vary":"Origin"};
   const json=x=>route.fulfill({status:200,headers,contentType:"application/json",body:JSON.stringify(x)});
   if(verb==="OPTIONS"){const requested=(await req.allHeaders())["access-control-request-headers"];if(requested)headers["Access-Control-Allow-Headers"]=requested;return route.fulfill({status:204,headers});}
   assert.equal((await req.allHeaders()).apikey,KEY,"SDK_KEY_NOT_PLACEHOLDER");
   authCalls.push(p);
   if(p==="/auth/v1/token"&&verb==="POST"&&u.searchParams.get("grant_type")==="password")return json({access_token:bearer(),token_type:"bearer",expires_in:100,expires_at:NOW+100,refresh_token:"fixture-refresh-token",user});
   if(p==="/auth/v1/user"&&verb==="GET")return json(user);
   if(p==="/rest/v1/rpc/lcm_access_context"&&verb==="POST")return json([{user_id:uid,display_name:"Conta sintética",role,domain_id:1,mfa_required:false,access_granted:true}]);
   if(p==="/rest/v1/rpc/lcm_admin_session_valid"&&verb==="POST")return json(active);
   if(p==="/auth/v1/logout"&&verb==="POST")return json({});
   unexpected.push("AUTH_ENDPOINT");return route.abort();
  }
  if(u.origin!==ORIGIN){unexpected.push("EXTERNAL_ORIGIN");return route.abort();}
  if((p===ROUTE||p==="/api/admin/snapshot")&&verb==="POST"){
   const headers=await req.allHeaders();assert.equal(headers.authorization,"Bearer "+bearer());assert.equal(headers.origin,ORIGIN);assert(!headers["cf-access-jwt-assertion"]);
   if(p===ROUTE){assert.deepEqual(req.postDataJSON(),{proposalDigest:D});observations.push(p);}else{assert.deepEqual(req.postDataJSON(),{});snapshots.push(p);}
   const oldFetch=globalThis.fetch,oldNow=Date.now;let result;
   try{globalThis.fetch=f.request;Date.now=()=>NOW*1000;result=await worker.fetch(new Request(ORIGIN+p,{method:"POST",headers:{Origin:ORIGIN,Authorization:headers.authorization,"Content-Type":"application/json","Cf-Access-Jwt-Assertion":access()},body:req.postData()}),env);}finally{globalThis.fetch=oldFetch;Date.now=oldNow;}
   assert.equal(result.status,200);if(p===ROUTE&&delayed){observed();await new Promise(r=>release=r);}
   return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:await result.text()}).catch(()=>{});
  }
  if(verb!=="GET"||p.startsWith("/api/")){unexpected.push("WRITE_OR_UNEXPECTED_API");return route.abort();}
  const rel=p.slice(1);if(p==="/favicon.ico")return route.fulfill({status:404,body:""});
  assert(rel&&!rel.includes("..")&&fs.existsSync(path.join(assets,rel)),"MISSING_REAL_ASSET");
  return route.fulfill({status:200,contentType:mime[path.extname(rel)]||"application/octet-stream",headers:p==="/auth-dev.html"?{"Content-Security-Policy":csp}:{},body:fs.readFileSync(path.join(assets,rel))});
 };
 try{
  await context.route("**/*",r=>resolve(r).catch(async()=>{unexpected.push("ROUTE_ASSERTION");await r.abort().catch(()=>{});}));
  await page.clock.setFixedTime(new Date(NOW*1000));
  await page.addInitScript(()=>{
    const trace=[];Object.defineProperty(globalThis,"__lcmTestTrace",{value:trace});
    let factory;
    Object.defineProperty(globalThis,"createLcmAuthController",{configurable:true,get(){return factory;},set(original){
     factory=(client,notify,diagnostic)=>{
      const aal=client.auth.mfa.getAuthenticatorAssuranceLevel.bind(client.auth.mfa);
      client.auth.mfa.getAuthenticatorAssuranceLevel=async(...args)=>{try{const r=await aal(...args);trace.push({step:"aal",current:r.data?.currentLevel??null,next:r.data?.nextLevel??null,error:r.error?.name??null});return r;}catch(e){trace.push({step:"aal-error",error:e.name});throw e;}};
      return original(client,s=>{trace.push({step:"phase",phase:s.phase,role:s.profile?.role??null,hasError:!!s.error});return notify(s);},d=>{trace.push({step:"diagnostic",stage:d.stage,code:d.code});if(diagnostic)diagnostic(d);});
     };
    }});
   });
   phase="navigation";await page.goto(ORIGIN+"/auth-dev.html?lang=pt");
  const panel=page.locator("#observer-read-only-panel"),field=panel.getByLabel("Identificador da proposta"),button=panel.getByRole("button",{name:"Consultar proposta"}),status=panel.getByRole("status");
  assert.equal(await panel.isVisible(),false);assert.equal(await page.locator("#admin-invite").isVisible(),false);
  phase="login";await page.locator("#email").fill("fixture@example.invalid");await page.locator("#password").fill("fixture-only-password");await page.locator("#login").getByRole("button",{name:"Entrar",exact:true}).click();
  phase="admin-panel";await page.locator("#connected-load").waitFor({state:"visible",timeout:15000});assert.equal(await page.locator("#admin-invite").isVisible(),false);
  // The actual historical Central only reveals its connected workspace after
  // its own snapshot handler loads and validates the institutional digest.
  assert.equal(await panel.isVisible(),false);
  phase="load-real-snapshot";await page.locator("#connected-load").click();
  await panel.waitFor({state:"visible",timeout:15000});assert.equal(snapshots.length,1);
  console.log("LCM_18S_BROWSER_SNAPSHOT_PASS");const priorCalls=f.calls.length;
  assert.equal(await button.isDisabled(),true);await field.fill("inválido");assert.equal(await button.isDisabled(),true);await field.fill(D);await button.click();
  phase="observation";await panel.getByText("Observação verificada.",{exact:true}).waitFor({timeout:15000});assert.equal(await panel.getByText("Publicação bloqueada.",{exact:true}).isVisible(),true);
  assert.equal(f.calls.length-priorCalls,22);assert.equal(await panel.getByRole("button").count(),1);
  assert(authCalls.includes("/rest/v1/rpc/lcm_admin_session_valid"));console.log("LCM_18S_BROWSER_OBSERVATION_PASS");
  phase="logout-inflight";delayed=true;const started=new Promise(r=>observed=r);await button.click();let timer;try{await Promise.race([started,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error("PENDING_OBSERVATION_NOT_STARTED")),15000))]);}finally{clearTimeout(timer);}
  await page.locator("#logout").click();await panel.waitFor({state:"hidden"});assert.equal(await field.inputValue(),"");
  const late=page.waitForResponse(r=>r.url()===ORIGIN+ROUTE&&r.request().method()==="POST",{timeout:15000});release();
  const lateResponse=await late;assert.equal(lateResponse.status(),200);console.log("LCM_18S_BROWSER_LATE_HEADERS_PASS");
  await page.locator("#login").waitFor({state:"visible"});
  const finalPhase=await page.evaluate(()=>globalThis.__lcmTestTrace.filter(e=>e.step==="phase").at(-1));
  assert.deepEqual(finalPhase,{step:"phase",phase:"login",role:null,hasError:false});console.log("LCM_18S_BROWSER_LOGOUT_PASS");
  await new Promise(r=>setTimeout(r,350));
  assert.equal(await panel.getByText("Observação verificada.").count(),0);
  assert.equal(await panel.isVisible(),false);assert.equal(await field.inputValue(),"");
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert.equal(observations.length,2);assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  console.log("LCM_18S_CHROMIUM_PASS real_sdk real_controller verified_snapshot no_external_network logout_inflight read_only");
 }catch(e){const trace=await page.evaluate(()=>({trace:globalThis.__lcmTestTrace??[],sectionMounted:document.getElementById("institutional-admin")?.dataset.mounted??null,sectionHidden:document.getElementById("institutional-admin")?.hidden??null,observerHidden:document.getElementById("observer-read-only-panel")?.hidden??null,authorizedHidden:document.getElementById("authorized")?.hidden??null})).catch(()=>null);console.error("LCM_18S_BROWSER_DIAGNOSTIC",JSON.stringify({phase,authCalls,observations:observations.length,snapshots:snapshots.length,errors,unexpected,trace}));throw e;}finally{if(release)release();await browser.close();}
}
main().catch(e=>{console.error("LCM_18S_CHROMIUM_FAILED",e.name);process.exitCode=1;});
