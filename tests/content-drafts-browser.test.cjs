"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs/promises"),{chromium,webkit}=require("playwright");
const {createServer}=require("../tools/content-drafts/serve.cjs");
const original=require("../data_news.json"),events=require("../data_events.json");
test("local editor browser flow and restricted server",async()=>{
 const server=createServer();await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
 const origin="http://127.0.0.1:"+server.address().port;
 try{
  for(const p of ["/AGENTS.md","/data_news.json","/package.json","/../README.md","/supabase/config.toml"])assert.equal((await fetch(origin+p)).status,404,p);
  assert.equal((await fetch(origin+"/",{method:"POST"})).status,405);
  for(const [engine,width] of [[chromium,1280],[webkit,390]]){
   const browser=await engine.launch();
   try{
    const page=await browser.newPage({viewport:{width,height:850},acceptDownloads:true}),errors=[];
    page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>d.accept());
    const res=await page.goto(origin);assert.ok(res.headers()["content-security-policy"].includes("connect-src 'none'"));
    const L=id=>page.locator("#"+id);
    await L("title-pt").waitFor();assert.equal(await L("title-pt").inputValue(),original[0].title.pt);
    await L("new").click();await L("image").selectOption("bemvindo.png");
    for(const l of ["pt","en","es"]){await L("title-"+l).fill("Synthetic "+l);await L("desc-"+l).fill("Description "+l);}
    await L("preview-lang").selectOption("es");assert.equal(await L("preview-title").textContent(),"Synthetic es");
    await L("title-es").fill('<img src=x onerror="window.injected=1">');
    assert.equal(await L("preview-title").locator("img").count(),0);await L("apply").click();assert.match(await L("status").textContent(),/inválido/);
    assert.equal(await page.evaluate(()=>window.injected),undefined);assert.equal(await L("export").isDisabled(),true);
    await L("title-es").fill("Synthetic es");await L("apply").click();assert.match(await L("status").textContent(),/aplicada/);
    const [download]=await Promise.all([page.waitForEvent("download"),L("export").click()]);
    const change=JSON.parse(await fs.readFile(await download.path(),"utf8"));assert.equal(change.path,"data_news.json");assert.match(change.baseSha,/^[0-9a-f]{40}$/);
    const rows=JSON.parse(change.content);assert.equal(rows.length,original.length+1);assert.deepEqual(rows.slice(0,-1),original);assert.equal(rows.at(-1).title.es,"Synthetic es");
    await L("bucket").selectOption("events");assert.equal(await L("day").inputValue(),events[0].day);
    await L("title-pt").fill("Synthetic event");await L("apply").click();assert.match(await L("status").textContent(),/aplicada/);
    const [eventDownload]=await Promise.all([page.waitForEvent("download"),L("export").click()]);
    const eventChange=JSON.parse(await fs.readFile(await eventDownload.path(),"utf8"));assert.equal(eventChange.path,"data_events.json");assert.equal(JSON.parse(eventChange.content)[0].id,events[0].id);
    await L("reset").click();assert.equal(await L("title-pt").inputValue(),events[0].title.pt);assert.equal(await L("export").isDisabled(),true);
    await L("bucket").selectOption("news");assert.equal(await L("export").isDisabled(),false);await L("reset").click();assert.equal(await L("export").isDisabled(),true);
    const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll("body *")].filter(e=>e.getBoundingClientRect().right>innerWidth+1||e.scrollWidth>e.clientWidth+1).slice(0,20).map(e=>({el:e.tagName+"#"+e.id,client:e.clientWidth,scroll:e.scrollWidth,right:Math.round(e.getBoundingClientRect().right)}))}));assert.ok(layout.scroll<=layout.width+1,JSON.stringify(layout));assert.deepEqual(errors,[]);
    console.log("PASS local editor "+width+"px: safe preview, invalid input, download, stable event ID, reset");
   }finally{await browser.close();}
  }
 }finally{await new Promise(resolve=>server.close(resolve));}
});
