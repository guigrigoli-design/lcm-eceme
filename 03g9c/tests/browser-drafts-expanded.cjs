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

  await page.goto(origin+"/test-dev");
  await page.locator("#connected-load").click();
  await page.locator('[data-field="intro"][data-language="pt"]').waitFor({timeout:5000});
  const status=async text=>page.waitForFunction(t=>document.getElementById("draft-status").textContent.includes(t),text,{timeout:8000});
  const connected=async text=>page.waitForFunction(t=>document.getElementById("connected-status").textContent.includes(t),text,{timeout:8000});
  const cases=[
   ["news","data_news.json","desc","pt","Notícias"],
   ["events","data_events.json","desc","pt","Eventos"],
   ["researchers","data_researchers.json","role","pt","Pesquisadores"],
   ["coordinators","data_coordinators.json","bio","pt","Coordenadores"],
   ["emeriti","data_emeriti.json","bio","pt","Eméritos"],
   ["domains_info","data_domains.json","description","pt","Domínios"],
   ["publications","data_publications.json","title",null,"Publicações"],
   ["theses","data_theses.json","title",null,"Teses e trabalhos"],
   ["ic.coords","data_ic.json","bio","pt","Iniciação científica"],
   ["ic.docs","data_ic.json","title",null,"Iniciação científica"],
   ["ic.students","data_ic.json","bio","pt","Iniciação científica"]
  ];
  for(const [section,path,fieldKey,lang,label] of cases){
   const sectionButton=page.locator('[data-section="'+section+'"]');
   await sectionButton.click();
   const selector='[data-field="'+fieldKey+'"]'+(lang?'[data-language="'+lang+'"]':':not([data-language])');
   const field=page.locator(selector);
   await field.waitFor({timeout:5000});
   const original=await field.inputValue(),edited=original+" [TESTE SINTÉTICO "+section+"]";
   const before=new Set(f.rows.keys());
   await field.fill(edited);
   assert.equal(await page.locator("#draft-save-new").isDisabled(),true,section+" dirty save gate");
   await page.locator("#editor button[type=submit]").click();
   assert.equal(await page.locator("#draft-save-new").isEnabled(),true,section+" applied edit");
   await page.locator("#connected-prepare").click();await connected("Proposta preparada");
   const prefix="Proposta validada: "+path+" | Digest: ",result=await page.locator("#connected-result").textContent();
   assert(result.startsWith(prefix),section+" prepared result");assert.match(result.slice(prefix.length),/^[a-f0-9]{64}$/);
   assert.equal(await page.locator("#connected-rehearse").isDisabled(),true);
   await page.locator("#draft-save-new").click();await status("Rascunho salvo no servidor");
   const additions=[...f.rows].filter(([id])=>!before.has(id));assert.equal(additions.length,1,section);
   const [id,row]=additions[0];assert.equal(row.path,path);assert.equal(row.version,1);
   const captured=JSON.parse(row.content),bucket=section.startsWith("ic.")?captured[section.slice(3)]:captured;
   const actual=lang?bucket[0][fieldKey][lang]:bucket[0][fieldKey];assert.equal(actual,edited,section+" stored");
   await page.locator("#reset-all").click();
   await sectionButton.click(); assert.equal(await field.inputValue(),original,section+" baseline");
   // Reload from immutable revision, not merely browser memory.
   await page.locator("#connected-disconnect").click();await page.locator("#connected-load").click();
   await page.locator('[data-field="intro"][data-language="pt"]').waitFor({timeout:5000});
   await page.locator("#draft-refresh").click();await status(f.rows.size+" rascunho(s) localizado(s)");
   const active=page.locator("#draft-list li").filter({has:page.getByRole("button",{name:"Arquivar",exact:true})});
   assert.equal(await active.count(),1,section+" active draft");
   assert.match(await active.innerText(),new RegExp(label));
   await active.getByRole("button",{name:"Recuperar",exact:true}).click();await status("Rascunho recuperado");
   assert.equal(await sectionButton.getAttribute("aria-current"),"true",section+" restored section");
   assert.equal(await field.inputValue(),edited,section+" restored value");
   await page.locator("#reset-all").click();
   await active.getByRole("button",{name:"Arquivar",exact:true}).click();await status("Rascunho arquivado");
   assert.equal(f.rows.get(id).archived,true,section+" archived");
   await sectionButton.click();assert.equal(await field.inputValue(),original,section+" clean end state");
   console.log("PASS "+section+" | prepare, save, reconnect, recover, archive, original preserved");
  }
  assert.equal(f.rows.size,cases.length);
  assert([...f.rows.values()].every(r=>r.archived));
  // An editorial draft crossing two data files must not be saved as one draft.
  await page.locator('[data-section="news"]').click();
  const news=page.locator('[data-field="desc"][data-language="pt"]');await news.fill((await news.inputValue())+" [MULTI]");
  await page.locator("#editor button[type=submit]").click();
  await page.locator('[data-section="events"]').click();
  const events=page.locator('[data-field="desc"][data-language="pt"]');await events.fill((await events.inputValue())+" [MULTI]");
  await page.locator("#editor button[type=submit]").click();
  assert.equal(await page.locator("#draft-save-new").isDisabled(),true);
  await page.locator("#connected-prepare").click();await connected("Prepare um arquivo por vez");
  await page.locator("#reset-all").click();
  assert.equal(await page.locator("#draft-save-new").isDisabled(),true);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  assert(posts.every(p=>["/api/admin/snapshot","/api/admin/prepare","/api/admin/drafts/save","/api/admin/drafts/list","/api/admin/drafts/load","/api/admin/drafts/archive"].includes(p)));
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  const snap=await (await f.call("/api/admin/snapshot")).json();
  assert.deepEqual(snap.data.data,f.snapshot.data,"immutable content");
  console.log("PASS cross-file isolation; no publication/submission; all synthetic data archived; no external network");
 }finally{if(browser)await browser.close();f.cleanup();}
})().catch(e=>{console.error(e);process.exitCode=1;});
