"use strict";
const path=require("node:path"),assert=require("node:assert/strict"),{build,id}=require("./publication-composed-fixture.cjs");
// Browser package is installed at the pinned reference checkout.
const reference=process.env.LCM_PUBLICATION_REFERENCE;
const {chromium}=require(path.join(reference,"node_modules/playwright"));
(async()=>{
 const f=build();let browser;
 try{
  // The fixture's actual server handler consumes its own generated Access assertion.
  // Use f.call for routed requests: same origin, verified fixture bearer, real HTTP service.
  const origin="https://lcm-eceme-dev.guigrigoli.workers.dev";
  const {bearer}=require(path.join(reference,"03g9c/tests/fixture.cjs"));
  browser=await chromium.launch({headless:true});
  const context=await browser.newContext(),page=await context.newPage(),errors=[],external=[],posts=[];
  page.on("pageerror",e=>errors.push(e.message));
  const html=f.html.replace(/<script src="(?:vendor\/supabase\.js|js\/(?:auth-dev-config|lcm-auth|auth-i18n|auth-dev-page)\.js)"><\/script>/g,"").replace("</body>",'<script src="test-driver.js"></script></body>');
  await context.route("**/*",async route=>{
   const req=route.request(),url=new URL(req.url());if(url.origin!==origin){external.push(url.origin);return route.abort();}
   if(url.pathname==="/test-dev")return route.fulfill({contentType:"text/html",body:html});
   if(url.pathname==="/test-driver.js")return route.fulfill({contentType:"application/javascript",body:'const p=document.getElementById("institutional-admin");p.hidden=false;p.inert=false;globalThis.testMount=LCMAdminMount.mount({sessionProvider:{getToken:async()=>'+JSON.stringify(bearer())+'},localProposalMode:true});'});
   if(Object.hasOwn(f.browserAssets,url.pathname.slice(1)))return route.fulfill({contentType:"application/javascript",body:f.browserAssets[url.pathname.slice(1)]});
   if(url.pathname.startsWith("/api/admin/")){
    posts.push(url.pathname);const headers=await req.allHeaders();assert.equal(headers.origin,origin);assert.equal(headers.authorization,"Bearer "+bearer());
    const result=await f.call(url.pathname,req.postDataJSON());return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:await result.text()});
   }
   if(url.pathname.endsWith(".css"))return route.fulfill({contentType:"text/css",body:"[hidden]{display:none!important}"});
   if(url.pathname.endsWith(".png"))return route.fulfill({status:404,body:""});
   return route.abort();
  });
  await page.goto(origin+"/test-dev");
  await page.locator("#connected-load").click();await page.locator('[data-field="intro"][data-language="pt"]').waitFor({timeout:10000});
  const panel=page.locator("#publication-panel"),input=panel.getByLabel("Identificador da proposta"),consult=panel.getByRole("button",{name:"Consultar proposta"}),approve=panel.getByRole("button",{name:"Aprovar proposta"});
  await input.fill(id);await consult.click();await panel.getByText("Comparação verificada.",{exact:true}).waitFor();
  assert.match(await panel.innerText(),/Notícia anterior/);assert.match(await panel.innerText(),/Notícia revisada/);assert.equal(await approve.isDisabled(),true);
  await panel.getByRole("checkbox").check();assert.equal(await approve.isEnabled(),true);
  await approve.click();await panel.getByText(/Proposta aprovada. Nenhum conteúdo foi publicado/).waitFor();
  assert.equal(f.simulation().state(),"approved");
  await consult.click();await panel.getByText("Comparação verificada.",{exact:true}).waitFor();assert.equal(await approve.count(),0);assert.equal(await panel.getByRole("button",{name:"Aprovar proposta",includeHidden:true}).isDisabled(),true);
  await page.evaluate(()=>globalThis.testMount.invalidate());assert.equal(await input.inputValue(),"");assert.equal(await panel.getByText("Notícia revisada").count(),0);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert(posts.every(p=>["/api/admin/snapshot","/api/admin/publication/inspect","/api/admin/publication/review"].includes(p)));
  console.log("PUBLICATION_COMPOSED_BROWSER_OK");
 }finally{if(browser)await browser.close();f.cleanup();}
})().catch(e=>{console.error(e);process.exitCode=1;});
