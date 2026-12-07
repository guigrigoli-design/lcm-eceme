const {chromium,webkit}=require("playwright");
const fs=require("node:fs");
(async()=>{
 fs.mkdirSync("visual-evidence",{recursive:true});
 const configs=[["desktop",chromium,{width:1440,height:900}],["mobile",chromium,{width:390,height:844}],["webkit-mobile",webkit,{width:390,height:844}]];
 for(const [name,engine,viewport] of configs){
  const browser=await engine.launch();
  const page=await browser.newPage({viewport,hasTouch:name!=="desktop",deviceScaleFactor:1});
  await page.route("**/data_access.json*",r=>r.fulfill({json:[{email:"review@example.invalid",pass:"test-only"}]}));
  await page.goto("http://127.0.0.1:4173/");
  await page.locator("main h2").first().waitFor({state:"visible",timeout:30000});
  await page.evaluate(()=>document.fonts.ready);
  async function shot(label){
   const p="visual-evidence/"+name+"-"+label+".jpg";
   const bytes=await page.screenshot({path:p,type:"jpeg",quality:55,animations:"disabled"});
   if(name!=="webkit-mobile")console.log("LCM_VISUAL:"+name+"-"+label+":"+bytes.toString("base64"));
  }
  async function nav(label){
   const toggle=page.locator("#lcm-menu-toggle");
   if(await toggle.isVisible()&&await toggle.getAttribute("aria-expanded")==="false")await toggle.click();
   await page.locator("#lcm-navigation").getByRole("button",{name:label,exact:true}).click();
   await page.locator("main > div").first().waitFor({state:"visible"});
  }
  await shot("home");
  if(name!=="desktop"){await page.locator("#lcm-menu-toggle").click();await shot("menu");}
  await nav("Integrantes");await shot("members");
  await nav("Área do Pesquisador");
  await page.getByPlaceholder("E-mail").fill("review@example.invalid");
  await page.getByPlaceholder("Senha").fill("test-only");
  await page.getByRole("button",{name:"Entrar",exact:true}).click();
  await page.getByRole("button",{name:"Publicar Pesquisa",exact:true}).click();
  await page.locator('[x-show="showProjectForm"]').waitFor({state:"visible"});
  await shot("modal");
  await browser.close();
 }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
