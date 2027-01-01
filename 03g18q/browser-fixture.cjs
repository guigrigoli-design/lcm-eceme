"use strict";
// Local browser harness: no external fetch, no real Access or Supabase token.
const http=require("node:http"),fs=require("node:fs"),path=require("node:path");
const {fixture,bearer,access,ORIGIN,ROUTE}=require("./fixture.cjs");
(async()=>{
 const f=await fixture(),script=fs.readFileSync(path.join(__dirname,"observer-browser.js"),"utf8"),driver='globalThis.testMount=LCMDevObserverBrowser.mount({panel:document.querySelector("main"),sessionProvider:{getToken:async()=>'+JSON.stringify(bearer())+'}});';
 const server=http.createServer(async(req,res)=>{
  try{
   if(req.url==="/fixture"&&req.method==="GET"){res.setHeader("Content-Type","text/html; charset=utf-8");return res.end('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>LCM - Teste local</title><main></main><script src="/observer-browser.js"></script><script src="/driver.js"></script></html>');}
   if(req.url==="/observer-browser.js"||req.url==="/driver.js"){res.setHeader("Content-Type","application/javascript");return res.end(req.url==="/driver.js"?driver:script);}
   if(req.url===ROUTE&&req.method==="POST"){
    const chunks=[];for await(const c of req){chunks.push(c);if(chunks.reduce((n,x)=>n+x.length,0)>1024)throw Error("too large");}
    let h={Origin:req.headers.origin||"",Authorization:req.headers.authorization||"","Content-Type":req.headers["content-type"]||"","Cf-Access-Jwt-Assertion":req.headers["x-fixture-deny"]==="yes"?"":access(),Cookie:"CF_Authorization=synthetic","Sec-Fetch-Site":"same-origin"};
    const r=await f.worker.fetch(new Request(ORIGIN+ROUTE,{method:"POST",headers:h,body:Buffer.concat(chunks)}),f.env);
    res.writeHead(r.status,Object.fromEntries(r.headers));return res.end(await r.text());
   }
   res.writeHead(404);res.end();
  }catch{res.writeHead(500);res.end();}
 });
 server.listen(0,"127.0.0.1",()=>console.log(server.address().port));
})().catch(()=>process.exit(1));
