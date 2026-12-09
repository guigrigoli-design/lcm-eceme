const {test,expect}=require("@playwright/test");
test.beforeEach(async({page})=>{
 await page.route("**/data_access.json*",r=>r.abort());
 await page.goto("/",{waitUntil:"domcontentloaded"});
 await expect(page.locator("main h2").first()).toBeVisible({timeout:30000});
});
async function nav(page,key){
 const toggle=page.locator("#lcm-menu-toggle");
 if(await toggle.isVisible() && await toggle.getAttribute("aria-expanded")==="false"){
  await toggle.click();
 }
 const button=page.locator("#lcm-navigation").getByRole("button",{name:key,exact:true,includeHidden:true});
 await expect(button).toBeVisible();
 await button.click();
 await expect(button).toHaveAttribute("aria-current","page");
 if(await toggle.isVisible()) await expect(toggle).toHaveAttribute("aria-expanded","false");
}
test("public navigation and no horizontal overflow",async({page})=>{
 const errs=[];page.on("pageerror",e=>errs.push(e.message));
 for(const label of ["Domínios","Eméritos","Coordenação","Integrantes","Capacitação de Novos Pesquisadores","Produção Acadêmica","Artigos Acadêmicos","Eventos","Contato","Início"]){
  await nav(page,label);
  await expect(page.locator("main > div").first()).not.toBeEmpty();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),label).toBe(true);
 }
 expect(errs).toEqual([]);
});
test("three languages and maintenance notice",async({page})=>{
 for(const [lang,label] of [["en","Domains"],["es","Dominios"],["pt","Domínios"]]){
  await page.locator('nav button').filter({has:page.locator('img[src*="'+({en:"us",es:"es",pt:"br"}[lang])+'.png"]')}).click();
  await expect(page.locator("main > div").first()).not.toBeEmpty();
  await nav(page,label);
  await expect(page.locator("main > div").first()).not.toBeEmpty();
 }
 await nav(page,"Área do Pesquisador");
 await expect(page.getByText("Acesso temporariamente suspenso",{exact:true})).toBeVisible();
 await expect(page.locator('input[type="password"]')).toHaveCount(0);
 await page.getByRole("button",{name:"Voltar ao início"}).click();
 await expect(page.getByText("Bem-vindo",{exact:true})).toBeVisible();
});
test("homepage layout and visible image",async({page})=>{
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
 await expect(page.locator("nav img").first()).toBeVisible();
});

test("responsive menu and keyboard dismissal",async({page})=>{
 const toggle=page.locator("#lcm-menu-toggle"), menu=page.locator("#lcm-navigation");
 if(await toggle.isVisible()){
  await expect(menu).toBeHidden();
  await toggle.click();
  await expect(menu).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded","true");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(toggle).toHaveAttribute("aria-expanded","false");
 }else await expect(menu).toBeVisible();
});
test("CNP tabs and suspended researcher area on all viewports",async({page})=>{
 await nav(page,"Capacitação de Novos Pesquisadores");
 await page.getByRole("button",{name:"Documentação",exact:true}).click();
 await expect(page.locator("main a").first()).toBeVisible();
 await nav(page,"Área do Pesquisador");
 await expect(page.getByText("Acesso temporariamente suspenso",{exact:true})).toBeVisible();
 await expect(page.locator('input[type="password"]')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
});

test("legacy credential endpoint and scripts not present",async({page,request})=>{for(const p of ["/data_access.json","/js/main.js","/js/views.js","/js/researcher_area.js","/researcher_area.js","/js/modules/view_researcher_area.js"]){const r=await request.head(p);expect(r.status(),p).toBe(404);}await nav(page,"Área do Pesquisador");await expect(page.getByText("Acesso temporariamente suspenso",{exact:true})).toBeVisible();});

test("public data injection is not executed in browser",async({page})=>{
 const sentinel="window.__lcmContentInjected=1";
 const rows=JSON.parse(JSON.stringify(require("../../data_news.json")));
 rows[0].title.pt='<img src=x onerror="'+sentinel+'">';
 let intercepted=0;
 await page.route("**/data_news.json*",async route=>{
  intercepted++;
  await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(rows)});
 });
 await page.reload({waitUntil:"domcontentloaded"});
 await expect(page.getByText("Bem-vindo",{exact:true})).toBeVisible({timeout:30000});
 expect(intercepted).toBeGreaterThan(0);
 await expect(page.locator("main h2").filter({hasText:rows[1].title.pt})).toHaveCount(0);
 expect(await page.evaluate(()=>window.__lcmContentInjected)).toBeUndefined();
 await expect(page.locator('main img[onerror*="__lcmContentInjected"]')).toHaveCount(0);
 await nav(page,"Integrantes");
 await expect(page.locator("main h4")).toHaveCount(43);
});
