"use strict";
const http=require("node:http"),fs=require("node:fs"),path=require("node:path"),{execFileSync}=require("node:child_process");
const root=path.resolve(__dirname,"../..");
function createServer(){
 const sha=execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim();
 if(!/^[0-9a-f]{40}$/.test(sha))throw Error("Git snapshot unavailable");
 const committed=f=>JSON.parse(execFileSync("git",["show",sha+":"+f],{cwd:root,encoding:"utf8",maxBuffer:4*1024*1024}));
 const snap={baseSha:sha,news:committed("data_news.json"),events:committed("data_events.json"),assets:committed("scripts/public-assets.json")};
 const files=new Map([["/",["text/html; charset=utf-8",path.join(__dirname,"editor.html")]],["/editor.css",["text/css; charset=utf-8",path.join(__dirname,"editor.css")]],["/editor.js",["text/javascript; charset=utf-8",path.join(__dirname,"editor.js")]],["/model.js",["text/javascript; charset=utf-8",path.join(__dirname,"model.cjs")]],["/content-safety.js",["text/javascript; charset=utf-8",path.join(root,"js/content-safety.js")]]]);
 return http.createServer((req,res)=>{
  res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("X-Frame-Options","DENY");res.setHeader("Referrer-Policy","no-referrer");
  res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none'; img-src 'none'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; object-src 'none'");
  if(!/^127\.0\.0\.1(?::[0-9]+)?$/.test(req.headers.host||"")){res.writeHead(403);return res.end();}
  if(req.method!=="GET"){res.writeHead(405);return res.end();}
  if(req.url==="/snapshot.js"){res.setHeader("Content-Type","text/javascript; charset=utf-8");return res.end("globalThis.LCMSnapshot="+JSON.stringify(snap).replace(/</g,"\\u003c").replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029")+";\n");}
  const file=files.get(req.url);if(!file){res.writeHead(404);return res.end();}
  try{const body=fs.readFileSync(file[1]);res.setHeader("Content-Type",file[0]);res.end(body);}catch{res.writeHead(500);res.end();}
 });
}
if(require.main===module){const server=createServer();server.listen(4183,"127.0.0.1",()=>console.log("Local draft editor only: http://127.0.0.1:4183/"));}
module.exports={createServer};
