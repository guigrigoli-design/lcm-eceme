"use strict";
// Isolated browser: fulfill the exact built production-candidate assets from disk.
// No external HTTP requests, real credentials, or production sign-in.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]),oldRoot=path.resolve(process.argv[3]);
const candidate=path.join(root,'dist-auth-release'),baseline=path.join(oldRoot,'dist-auth-release');
const {chromium}=require(require.resolve('playwright',{paths:[root]}));
const SITE='https://cienciasmilitares.org',ADMIN='https://lcm-eceme-admin-prod.guigrigoli.workers.dev/';
const publicFiles=require(path.join(root,'scripts/public-assets.json'));
const oldPublic=require(path.join(oldRoot,'scripts/public-assets.json'));
const walk=(d,p='')=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>{assert(!e.isSymbolicLink());return e.isDirectory()?walk(path.join(d,e.name),p+e.name+'/'):[p+e.name]});
const extra=walk(candidate).filter(f=>!publicFiles.includes(f)).sort();
assert.deepEqual(extra,walk(baseline).filter(f=>!oldPublic.includes(f)).sort(),'Auth asset inventory drift');
for(const name of extra)assert.deepEqual(fs.readFileSync(path.join(candidate,name)),fs.readFileSync(path.join(baseline,name)),`Auth asset changed: ${name}`);
assert.equal(publicFiles.length,oldPublic.length+1);
assert.deepEqual(publicFiles.filter(f=>!oldPublic.includes(f)),['js/content-safety.js']);
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.woff2':'font/woff2','.ttf':'font/ttf'};
const config=fs.readFileSync(path.join(candidate,'js/auth-dev-config.js'),'utf8');
assert(config.includes('sb_publishable_SYNTHETIC_TEST_ONLY')&&config.includes('"invitesEnabled":false'));
const navLabels={pt:['Início','Domínios','Eméritos','Coordenação','Integrantes','Capacitação de Novos Pesquisadores','Produção Acadêmica','Artigos Acadêmicos','Eventos','Contato','Área do Pesquisador'],en:['Home','Domains','Emeritus','Leadership','Members','Training of New Researchers','Academic Production','Academic Articles','Events','Contact','Researcher Area'],es:['Inicio','Dominios','Eméritos','Coordinación','Integrantes','Capacitación de Nuevos Investigadores','Producción Acadêmica','Artículos Académicos','Eventos','Contacto','Área del Investigador']};
const loginLabels={pt:'Entrar',en:'Sign in',es:'Iniciar sesión'};
const langButtons={pt:'Português',en:'English',es:'Español'};
const fallbackPNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGEQAAAAASUVORK5CYII=','base64');
const tailwind=fs.readFileSync(path.join(root,'03g11-test-tailwind.css'),'utf8');
const tailwindShim='const style=document.createElement("style"); style.textContent='+JSON.stringify(tailwind)+';document.head.append(style);';
const alpine=fs.readFileSync(path.join(root,'node_modules/alpinejs/dist/cdn.min.js'));
const faRoot=path.join(root,'node_modules/@fortawesome/fontawesome-free');

async function nav(page,label){
 const toggle=page.locator('#lcm-menu-toggle');
 if(await toggle.isVisible() && await toggle.getAttribute('aria-expanded')==='false')await toggle.click();
 const b=page.locator('#lcm-navigation').getByRole('button',{name:label,exact:true,includeHidden:true});
 await b.waitFor({state:'visible',timeout:10000});await b.click();
 await page.waitForFunction(()=>document.querySelector('main > div')?.textContent.trim().length>0);
 assert.equal(await b.getAttribute('aria-current'),'page',label);
 if(await toggle.isVisible())assert.equal(await toggle.getAttribute('aria-expanded'),'false',label+' mobile menu');
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' horizontal overflow');
}
async function check(width,browser){
 const context=await browser.newContext({viewport:{width,height:900},hasTouch:width<=768,serviceWorkers:'block'});
 let prodRequests=0,unexpected=[],errors=[];
 try{
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin===SITE){
    let f=url.pathname==='/'?'index.html':url.pathname==='/auth-dev'?'auth-dev.html':decodeURIComponent(url.pathname.slice(1));
    if(![...publicFiles,...extra].includes(f)||f==='_headers')return route.fulfill({status:404,body:''});
    const body=fs.readFileSync(path.join(candidate,f));
    return route.fulfill({status:200,contentType:mime[path.extname(f)]||'application/octet-stream',body:req.method()==='HEAD'?Buffer.alloc(0):body});
   }
   if(url.origin==='https://cdn.tailwindcss.com')return route.fulfill({contentType:'application/javascript',body:tailwindShim});
   if(url.origin==='https://cdn.jsdelivr.net'&&url.pathname==='/npm/alpinejs@3.13.3/dist/cdn.min.js')return route.fulfill({contentType:'application/javascript',body:alpine});
   if(url.origin==='https://cdnjs.cloudflare.com'&&url.pathname.startsWith('/ajax/libs/font-awesome/6.4.2/')){
    const rel=url.pathname.slice('/ajax/libs/font-awesome/6.4.2/'.length);if(/^(?:css\/all\.min\.css|webfonts\/[a-zA-Z0-9_.-]+\.(?:woff2|ttf))$/.test(rel)&&fs.existsSync(path.join(faRoot,rel)))return route.fulfill({contentType:mime[path.extname(rel)],body:fs.readFileSync(path.join(faRoot,rel))});
   }
   if(url.origin==='https://flagcdn.com'||url.origin==='https://images.unsplash.com'||url.origin==='https://via.placeholder.com')return route.fulfill({contentType:'image/png',body:fallbackPNG});
   // The unchanged institutional contact page embeds a Google map. Mock its
   // frame rather than sending any real requests or testing a third-party API.
   if(url.origin==='https://www.google.com'&&url.pathname==='/maps/embed')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Isolated map placeholder</title><p>Map preview (offline test)</p>'});
   if(url.origin==='https://fskzxgkvblyltxkkjmqs.supabase.co')prodRequests++;
   else unexpected.push(url.origin);
   return route.abort();
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(SITE+'/',{waitUntil:'domcontentloaded'});await page.locator('main h2').first().waitFor({state:'visible',timeout:30000});
  for(const lang of ['pt','en','es']){
   await page.getByRole('button',{name:langButtons[lang],exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('main > div')?.textContent.trim().length>0);
   for(const label of navLabels[lang]){
    await nav(page,label);
    if(label===navLabels[lang][7])assert.equal(await page.locator('main h4').count(),65,'All 65 publications render');
    if(label===navLabels[lang][4])assert.equal(await page.locator('main h4').count(),43,'All 43 researchers render');
   }
   const login=page.locator('main').getByRole('link',{name:loginLabels[lang],exact:true});
   assert.equal(await login.getAttribute('href'),'auth-dev.html?lang='+lang);
   const toggle=page.locator('#lcm-menu-toggle');if(await toggle.isVisible()&&await toggle.getAttribute('aria-expanded')==='false')await toggle.click();
   const admin=page.locator('#lcm-navigation').getByRole('link',{name:lang==='en'?'Administrative Center':'Central Administrativa',exact:true});
   assert(await admin.isVisible());assert.equal(await admin.getAttribute('href'),ADMIN);assert.equal(await admin.getAttribute('referrerpolicy'),'no-referrer');
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'admin menu overflow');
   if(await toggle.isVisible())await page.keyboard.press('Escape');
   await login.click();await page.waitForURL(SITE+'/auth-dev.html?lang='+lang);
   await page.locator('#login input[type=password]').waitFor({state:'visible',timeout:15000});
   assert.equal(await page.locator('#auth-language').inputValue(),lang);
   assert(!(await page.locator('#admin-invite').isVisible()),'Invitations visible');
   assert(!(await page.locator('#authorized').isVisible()),'Unauthorized profile exposed');
   await page.goto(SITE+'/',{waitUntil:'domcontentloaded'});await page.locator('main h2').first().waitFor({state:'visible',timeout:30000});
  }
  // Use browser fetch, which is intercepted by context.route. Never use
  // APIRequestContext for these synthetic-origin probes.
  for(const p of ['/data_access.json','/data_projects.json','/private-server/snapshot.json','/03g11/preflight-result.json','/tools/content-review/gate.cjs','/js/modules/view_researcher_area.js'])assert.equal(await page.evaluate(async path=>(await fetch(path,{method:'HEAD'})).status,p),404,p);
  assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);assert.equal(prodRequests,0);
  console.log(`PASS browser ${width}px: 33 navigation checks, 3 public login links/forms, 3 protected admin links; no external HTTP`);
 }finally{await context.close()}
}
(async()=>{const browser=await chromium.launch({headless:true});try{for(const widths of [[360,390],[430,768],[1280,1440]])await Promise.all(widths.map(width=>check(width,browser)))}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
