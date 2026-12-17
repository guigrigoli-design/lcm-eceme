"use strict";
// Exact composed frontend, synthetic routed origin, actual dual-gate handler; no public network.
const {chromium}=require("playwright"),assert=require("node:assert/strict"),{build,origin,bearer,accessToken}=require("./fixture.cjs");
(async()=>{
 const f=build();let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.env.LCM_TEST_CHROMIUM?{executablePath:process.env.LCM_TEST_CHROMIUM}:{})});const context=await browser.newContext(),page=await context.newPage(),errors=[],external=[],posts=[],responses=[];
  page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>d.accept());
  const html=f.html.replace(/<script src="(?:vendor\/supabase\.js|js\/(?:auth-dev-config|lcm-auth|auth-i18n|auth-dev-page)\.js)"><\/script>/g,"").replace("</body>",'<script src="test-driver.js"></script></body>');
  await context.route("**/*",async route=>{
   const req=route.request(),url=new URL(req.url());if(url.origin!==origin){external.push(url.origin);return route.abort();}
   if(url.pathname==="/test-dev")return route.fulfill({contentType:"text/html",body:html});
   if(url.pathname==="/test-driver.js")return route.fulfill({contentType:"application/javascript",body:'const p=document.getElementById("institutional-admin");p.hidden=false;p.inert=false;globalThis.testMount=LCMAdminMount.mount({sessionProvider:{getToken:async()=>'+JSON.stringify(bearer())+'},localProposalMode:true});'});
   if(Object.hasOwn(f.browserAssets,url.pathname.slice(1)))return route.fulfill({contentType:"application/javascript",body:f.browserAssets[url.pathname.slice(1)]});
   if(url.pathname.startsWith("/api/admin/")){
    posts.push(url.pathname);
    const headers=new Headers(await req.allHeaders());assert.equal(headers.get("origin"),origin);headers.set("Cf-Access-Jwt-Assertion",accessToken());
    const response=await f.h(new Request(req.url(),{method:req.method(),headers,body:req.postData()}));responses.push([url.pathname,response.status]);
    return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
   }
   if(url.pathname.endsWith(".css"))return route.fulfill({contentType:"text/css",body:"[hidden]{display:none!important}"});
   if(url.pathname.endsWith(".png"))return route.fulfill({status:404,body:""});
   return route.abort();
  });
  await page.goto(origin+"/test-dev");const field=page.locator('[data-field="intro"][data-language="pt"]');
  const state=async text=>page.waitForFunction(t=>document.getElementById("draft-status").textContent.includes(t),text);
  await page.locator("#connected-load").click();try{await field.waitFor({timeout:5000});}catch(e){console.error({status:await page.locator("#connected-status").textContent(),errors,posts,responses,external});throw e;}
  const original=await field.inputValue(),edited="Texto de homologação sintético persistente.";
  assert.equal(await page.locator("#draft-save-new").isDisabled(),true);
  await field.fill(edited);assert.equal(await page.locator("#draft-save-new").isDisabled(),true);
  await page.locator("#editor button[type=submit]").click();
  await page.locator("#draft-save-new").click();await state("Rascunho salvo no servidor");
  assert.equal(f.rows.size,1);assert.equal(await page.locator("#draft-save-version").isEnabled(),true);
  // New version, explicit reload in fresh page, then recover.
  await field.fill(edited+" Versão 2.");await page.locator("#editor button[type=submit]").click();await page.locator("#draft-save-version").click();await state("Rascunho salvo no servidor");
  assert.equal([...f.rows.values()][0].version,2);
  await page.reload();await page.locator("#connected-load").click();try{await field.waitFor({timeout:5000});}catch(e){console.error({status:await page.locator("#connected-status").textContent(),errors,posts,responses,external});throw e;}assert.equal(await field.inputValue(),original);
  await page.locator("#draft-refresh").click();await state("1 rascunho(s) localizado(s)");
  await page.getByRole("button",{name:"Recuperar",exact:true}).click();await state("Rascunho recuperado");
  assert.equal(await field.inputValue(),edited+" Versão 2.");
  await page.locator("#reset-all").click();assert.equal(await field.inputValue(),original);
  await page.getByRole("button",{name:"Arquivar",exact:true}).click();await state("Rascunho arquivado");
  assert.equal(await page.getByRole("button",{name:"Recuperar",exact:true}).isDisabled(),true);
  await page.getByRole("button",{name:"Reativar",exact:true}).click();await state("Rascunho reativado");
  await page.getByRole("button",{name:"Recuperar",exact:true}).click();await state("Rascunho recuperado");assert.equal(await field.inputValue(),edited+" Versão 2.");
  await page.evaluate(()=>globalThis.testMount.invalidate());assert.equal(await field.count(),0);assert.equal(await page.locator("#draft-list li").count(),0);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert(posts.every(p=>["/api/admin/snapshot","/api/admin/drafts/save","/api/admin/drafts/list","/api/admin/drafts/load","/api/admin/drafts/archive"].includes(p)));
  console.log("DEV_DRAFT_UI: save, version, reload, recover, archive, reactivate, invalidate; no publishing or external network");
 }finally{if(browser)await browser.close();f.cleanup();}
})().catch(e=>{console.error(e);process.exitCode=1;});
