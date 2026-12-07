const {test,expect}=require("@playwright/test");
const synthetic=[{email:"test@example.invalid",pass:"test-only"}];
test.beforeEach(async({page})=>{
 await page.route("**/data_access.json*",r=>r.abort());
 await page.route("**/vendor/supabase.js",r=>r.fulfill({contentType:"application/javascript",body:"window.supabase={createClient:()=>{let user=null;return {auth:{signInWithPassword:async({email,password})=>{if(email!==\"test@example.invalid\"||password!==\"test-only\")return {error:{code:\"invalid_credentials\"}};user={id:\"00000000-0000-4000-8000-000000000001\"};return {data:{user}};},getUser:async()=>({data:{user}}),mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:\"aal1\",nextLevel:\"aal1\"}})},onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>{user=null;return {data:{}};}},rpc:async()=>({data:user?[{user_id:user.id,display_name:\"Synthetic researcher\",role:\"researcher\",access_granted:true,mfa_required:false}]:[]})};}};"}));
 await page.goto("/");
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
test("three languages and researcher login",async({page})=>{
 for(const [lang,label] of [["en","Domains"],["es","Dominios"],["pt","Domínios"]]){
  await page.locator('nav button').filter({has:page.locator('img[src*="'+({en:"us",es:"es",pt:"br"}[lang])+'.png"]')}).click();
  await expect(page.locator("main > div").first()).not.toBeEmpty();
  await nav(page,label);
  await expect(page.locator("main > div").first()).not.toBeEmpty();
 }
 await nav(page,"Área do Pesquisador");
 await page.getByPlaceholder("E-mail").fill(synthetic[0].email);
 await page.getByPlaceholder("Senha").fill(synthetic[0].pass);
 await page.getByRole("button",{name:"Entrar",exact:true}).click();
 await expect(page.getByText("Painel Acadêmico LCM")).toBeVisible();
 await expect(page.getByRole("button",{name:"Gestão administrativa",exact:true})).toHaveCount(0);
 await page.getByRole("button",{name:"Sair",exact:true}).click();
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
test("CNP tabs and researcher project modal on all viewports",async({page})=>{
 await nav(page,"Capacitação de Novos Pesquisadores");
 await page.getByRole("button",{name:"Documentação",exact:true}).click();
 await expect(page.locator("main a").first()).toBeVisible();
 await nav(page,"Área do Pesquisador");
 await page.getByPlaceholder("E-mail").fill(synthetic[0].email);
 await page.getByPlaceholder("Senha").fill(synthetic[0].pass);
 await page.getByRole("button",{name:"Entrar",exact:true}).click();
 await expect(page.getByText("Painel Acadêmico LCM")).toBeVisible();
 await page.getByRole("button",{name:"Publicar Pesquisa",exact:true}).click();
 const modal=page.locator('[x-show="showProjectForm"]');
 await expect(modal).toBeVisible();
 await expect(modal.getByRole("button",{name:"Cancelar",exact:true})).toBeVisible();
 expect(await modal.evaluate(el=>{const r=el.firstElementChild.getBoundingClientRect();return r.width<=innerWidth+1&&r.height<=innerHeight+1;})).toBe(true);
 await modal.getByRole("button",{name:"Cancelar",exact:true}).click();
 await expect(modal).toBeHidden();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
});

test("enforced CSP blocks inline script and protects both entry pages",async({page})=>{
 for(const path of ["/","/auth-dev.html"]){
  const r=await page.goto(path);
  const csp=r.headers()["content-security-policy"];
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");
  if(path!=="/")expect(csp).not.toContain("'unsafe-eval'");
  await page.evaluate(()=>{window.__lcmInlineProbe=0;const s=document.createElement("script");s.textContent="window.__lcmInlineProbe=1";document.head.append(s);});
  expect(await page.evaluate(()=>window.__lcmInlineProbe)).toBe(0);
 }
});
