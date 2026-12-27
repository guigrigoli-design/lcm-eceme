"use strict";
// Test-only adapter: materializes the real 03G.9C synthetic fixture with private
// candidate patches. Never uses live auth, Supabase, Cloudflare or GitHub credentials.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),{createHash,createHmac}=require("node:crypto");
const {createPublicationTransport}=require("./publication-transport.cjs");
const root=__dirname,compose=require("./publication-compose.cjs");
const hash=s=>createHash("sha256").update(s).digest("hex");
const id="a".repeat(64),base="b".repeat(40),secret="c".repeat(64);
const lang=t=>({pt:t,en:t,es:t}),before=[{title:lang("Notícia anterior"),desc:lang("Texto de teste"),image:"brasao-lcm.png"}],after=[{...before[0],title:lang("Notícia revisada")}];
const raw=JSON.stringify(after),plan=hash(JSON.stringify({path:"data_news.json",baseSha:base,content:JSON.stringify(after,null,2)+"\n"}));
function createSimulation({verifySession}){
 let state="submitted",own=false,failDecision=false;const calls=[];
 const history=[{operation:"submitted",at:"2026-12-27T12:00:00Z",actorRole:"author"}];
 const service=createPublicationTransport({mode:"dev-publication-candidate",authOrigin:"https://myfgimscxvczmkhxunij.supabase.co",publishableKey:"sb_publishable_SYNTHETIC_TEST_ONLY_000",secret,verifySession,prepare:async()=>{throw Error("SUBMISSION_NOT_WIRED");},readHead:async()=>base,readCanonicalSnapshot:async()=>({sha:base,rows:before,assets:["brasao-lcm.png"]}),now:()=>1000,canonicalRevision:base,
  request:async(url,opt)=>{
   assert.equal(url,"https://myfgimscxvczmkhxunij.supabase.co/rest/v1/rpc/lcm_dev_publication_v1");
   const e=JSON.parse(opt.body),q=JSON.parse(e.p_request);
   assert.equal(e.p_proof,createHmac("sha256",secret).update(e.p_request).digest("hex"));calls.push(q.op);
   if(q.digest!==id)return Response.json({status:"not_found"});
   if(q.op==="inspect")return Response.json({status:"inspected",digest:id,planDigest:plan,contentDigest:hash(raw),path:"data_news.json",baseSha:base,version:1,state,own,eligible:true,content:raw,history});
   if(q.op!=="review"||q.planDigest!==plan||state!=="submitted"||own)return Response.json({status:"forbidden"});
   if(failDecision)throw Error("SYNTHETIC_TIMEOUT");
   state=q.decision==="approve"?"approved":"rejected";history.push({operation:state,at:"2026-12-27T12:01:00Z",actorRole:"reviewer"});
   return Response.json({status:state,digest:id});
  }});
 return {service,calls,setOwn:v=>{own=v;},fail:()=>{failDecision=true;},state:()=>state};
}
function once(s,a,b){assert.equal(s.split(a).length,2,"FIXTURE_ANCHOR_CHANGED");return s.replace(a,b);}
function build(){
 const reference=process.env.LCM_PUBLICATION_REFERENCE;
 assert(reference&&path.isAbsolute(reference)&&process.env.LCM_PUBLICATION_TEST_ONLY==="1","FIXTURE_ONLY");
 const filename=path.join(reference,"03g9c/tests/fixture.cjs"),generated=path.join(path.dirname(filename),"fixture-publication-generated.cjs");
 let s=fs.readFileSync(filename,"utf8");
 // Compose actual prior server/HTML/browser patches, preserving the original fixture's Access and auth verifiers.
 s=once(s,'const patch=require("../dev-drafts/integrate.cjs");','const patch=require("../dev-drafts/integrate.cjs"),pub=require('+JSON.stringify(path.join(root,"publication-compose.cjs"))+'),make=require('+JSON.stringify(__filename)+').createSimulation;');
 s=once(s,'for(const p of patch.serverPaths)write(p,patch.server(read(source,p),p));','for(const p of patch.serverPaths){let b=patch.server(read(source,p),p);if(pub.serverPaths.includes(p))b=pub.server(b,p);write(p,b);}');
 s=once(s,'html=patch.browser(pol.page(d.html,{host:true}),"auth-dev.html");','html=pub.browser(patch.browser(pol.page(d.html,{host:true}),"auth-dev.html"),"auth-dev.html");');
 s=once(s,' const {createDevAccessHttp}=require',' for(const p of pub.browserPaths.filter(x=>x!=="auth-dev.html"))browserAssets[p]=pub.browser(browserAssets[p],p);\n browserAssets["lcm-admin/publication-review-ui.js"]=fs.readFileSync('+JSON.stringify(path.join(root,"publication-review-ui.js"))+',"utf8");\n let simulation;\n const {createDevAccessHttp}=require');
 s=once(s,'function handler(enabled=true){','function handler(enabled=true,publicationEnabled=true){');
 s=once(s,'draftSecret:enabled?secret:undefined,','draftSecret:enabled?secret:undefined,...(publicationEnabled?{publicationFactory:({verifySession})=>{simulation=make({verifySession});return simulation.service;}}:{}),');
 s=once(s,'return {tmp,html,browserAssets,h,snapshot,rows,calls,call,getRaw,disable:','return {tmp,html,browserAssets,h,snapshot,rows,calls,call,getRaw,simulation:()=>simulation,callDisabled:(route,body)=>handler(true,false)(new Request(origin+route,{method:"POST",headers:{Origin:origin,Authorization:"Bearer "+bearer(),"Content-Type":"application/json","Cf-Access-Jwt-Assertion":accessToken()},body:JSON.stringify(body)})),disable:');
 fs.writeFileSync(generated,s,{flag:"wx",mode:0o600});
 try{const f=require(generated).build();return f;}finally{delete require.cache[generated];fs.unlinkSync(generated);}
}
module.exports={build,createSimulation,id,plan};
