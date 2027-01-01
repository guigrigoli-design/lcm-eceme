"use strict";
// Only synthetic sandbox source; no institutional data or hosted endpoints.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),assert=require("node:assert/strict"),{execFileSync}=require("node:child_process"),{generateKeyPairSync,sign,createHmac,createHash}=require("node:crypto");
const reference=process.env.LCM_DEV_REFERENCE_DIR||path.resolve(__dirname,"../.."),devPatch=require(path.join(reference,"03g9c/dev-drafts/integrate.cjs")),prod=require("../derive-prod.cjs");
const patch={serverPaths:devPatch.serverPaths,server:(s,p)=>prod.server(devPatch.server(s,p),p),browser:(s,p)=>prod.transform(devPatch.browser(s,p))};
const source=process.env.LCM_TEST_SANDBOX_SOURCE||path.join(reference,"03g9c/fixtures"),stage=process.env.LCM_TEST_SANDBOX_STAGE||source;
const read=(r,p)=>fs.readFileSync(path.join(r,p),"utf8");
const host=p=>process.env.LCM_TEST_HOST_GIT==="1"?execFileSync("git",["show","1d04d278528f770bf098d28b4e778600e14f3c6b:"+p],{encoding:"utf8"}):read(source,p);
const origin="https://lcm-eceme-admin-prod.guigrigoli.workers.dev",authOrigin="https://fskzxgkvblyltxkkjmqs.supabase.co",teamOrigin="https://synthetic.cloudflareaccess.com",audience="a".repeat(64),allowedEmail="fixture@example.invalid";
const user="11111111-1111-4111-8111-111111111111",session="22222222-2222-4222-8222-222222222222",secret="c".repeat(64);
const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url"),hash=c=>createHash("sha256").update(c).digest("hex");
const bearer=(patch={})=>enc({alg:"ES256"})+"."+enc({iss:authOrigin+"/auth/v1",aud:"authenticated",role:"authenticated",aal:"aal2",is_anonymous:false,sub:user,session_id:session,iat:900,exp:1100,...patch})+".c2ln";
const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048}),jwk={...publicKey.export({format:"jwk"}),kid:"synthetic-key",alg:"RS256",use:"sig"};
function accessToken(extra={}){const raw=enc({alg:"RS256",typ:"JWT",kid:jwk.kid})+"."+enc({iss:teamOrigin,aud:[audience],type:"app",sub:"synthetic-user",email:allowedEmail,iat:900,nbf:900,exp:1100,...extra});return raw+"."+sign("RSA-SHA256",Buffer.from(raw),privateKey).toString("base64url");}
function build(){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-synthetic-drafts-"));
 function write(p,c){const dst=path.join(tmp,p);fs.mkdirSync(path.dirname(dst),{recursive:true});fs.writeFileSync(dst,c);}
 const deps=["tools/content-review/dev-access-verifier.cjs","tools/content-review/dev-session-verifier.cjs","tools/content-review/dev-prepared-snapshot.cjs","tools/content-review/dev-supabase-session-verifier.cjs","tools/content-review/institutional-read-plan.json","tools/content-review/gate.cjs","tools/content-review/expanded-gate.cjs","tools/content-review/ic-transfer.cjs","tools/admin-center/model.cjs","tools/admin-center/fixtures.js","js/content-safety.js",...["academic-catalog","member-catalog","research-structure","ic-catalog","institutional-content"].flatMap(k=>["model.cjs","fixtures.js"].map(f=>"tools/"+k+"/"+f))];
 for(const p of deps)write(p,prod.transform(read(source,p)));
 for(const p of patch.serverPaths)write(p,patch.server(read(source,p),p));
 write("tools/content-review/dev-draft-store.cjs",read(path.resolve(__dirname,"../prod-drafts"),"worker-store.cjs"));
 const {seal}=require(path.join(tmp,"tools/content-review/dev-prepared-snapshot.cjs")),fixture=require(path.join(tmp,"tools/admin-center/fixtures.js"));
 const png=[...new Set([...Object.values(fixture.assets).flat(),"synthetic-legacy.png"])],assets=Object.fromEntries(["members","domains","ic","news"].map(k=>[k,[...png]])),snapshot=seal({data:fixture.data,assets});
 const d=require(path.join(stage,"tools/migration/compose-admin-dev.cjs")).composeDev({html:host("auth-dev.html"),controller:host("js/auth-dev-page.js"),fragment:read(source,"tools/admin-center/institutional-panel.html"),editor:read(source,"tools/admin-center/editor.js"),digest:snapshot.snapshotDigest});
 const pol=require(path.join(stage,"tools/admin-center/polish-interface.cjs")),html=patch.browser(pol.page(d.html,{host:true}),"auth-dev.html");
 const original={"lcm-admin/dev-transport.js":"tools/admin-center/dev-transport.js","lcm-admin/connected-client.js":"tools/admin-center/connected-client.js","lcm-admin/admin-model.js":"tools/admin-center/model.cjs","lcm-admin/dev-client.js":"tools/admin-center/institutional-dev-client.js"};
 const browserAssets=Object.fromEntries(Object.entries(original).map(([p,q])=>[p,patch.browser(read(source,q),p)]));
 browserAssets["lcm-admin/admin-editor.js"]=patch.browser(pol.editor(d.editor),"lcm-admin/admin-editor.js");
 for(const [p,q] of Object.entries({"safety":"js/content-safety.js","academic-model":"tools/academic-catalog/model.cjs","members-model":"tools/member-catalog/model.cjs","structure-model":"tools/research-structure/model.cjs","ic-model":"tools/ic-catalog/model.cjs","intro-model":"tools/institutional-content/model.cjs","institutional-session":"tools/admin-center/institutional-session.js","institutional-mount":"tools/admin-center/institutional-mount.js"}))browserAssets["lcm-admin/"+p+".js"]=prod.transform(read(source,q));
 browserAssets["lcm-admin/dev-baseline.js"]=d.baseline;
 browserAssets["lcm-admin/draft-client.js"]=prod.browser(read(path.join(reference,"03g9c/dev-drafts"),"browser-client.js"),"lcm-admin/draft-client.js");
 browserAssets["lcm-admin/draft-ui.js"]=prod.transform(read(path.join(reference,"03g9c/dev-drafts"),"browser-ui.js"));
 const {createDevAccessHttp}=require(path.join(tmp,"tools/content-review/dev-access-http.cjs"));
 const rows=new Map(),calls=[];let active=true;
 function db(q){
  const k=q.id,prior=rows.get(k),meta=x=>Object.fromEntries(["id","path","baseRevision","snapshotDigest","version","contentDigest","savedAt","archived"].map(key=>[key,x[key]]));
  if(q.op==="list")return {status:"listed",drafts:[...rows.values()].map(meta)};
  if(q.op==="load")return prior&&!prior.archived?{status:"found",...meta(prior),content:prior.content}:{status:"not_found"};
  if(q.op==="save"){
   if(prior&&prior.version!==q.expectedVersion||!prior&&q.expectedVersion!==0)return {status:"conflict"};
   if(prior?.archived)return {status:"archived"};
   const row={id:k,path:q.path,baseRevision:q.baseRevision,snapshotDigest:q.snapshotDigest,content:q.content,contentDigest:q.contentDigest,version:q.expectedVersion+1,savedAt:"2026-12-16T00:00:00Z",archived:false};
   assert.equal(hash(q.content),q.contentDigest);rows.set(k,row);return {status:"saved",id:k,version:row.version,contentDigest:row.contentDigest,savedAt:row.savedAt};
  }
  if(q.op==="archive"){
   if(!prior)return {status:"not_found"};if(prior.version!==q.expectedVersion||prior.archived!==q.expectedArchived)return {status:"conflict"};
   prior.archived=q.archived;return {status:"changed",id:k,version:prior.version,archived:prior.archived};
  }
  throw Error("Unexpected mock operation");
 }
 function handler(enabled=true){
  const access={teamOrigin,audience,allowedEmail,now:()=>1000,request:async url=>{assert.equal(url,teamOrigin+"/cdn-cgi/access/certs");return Response.json({keys:[jwk]});}};
  const admin={mode:"production-candidate",origin,authOrigin,publishableKey:"sb_publishable_synthetic",now:()=>1000,snapshotRaw:Buffer.from(JSON.stringify(snapshot)),expectedDigest:snapshot.snapshotDigest,draftSecret:enabled?secret:undefined,
   request:async(url,opt)=>{
    calls.push(url);assert.equal(opt.headers.Authorization,"Bearer "+bearer());assert.equal(new Headers(opt.headers).has("cookie"),false);
    if(url===authOrigin+"/auth/v1/user")return Response.json({id:user,is_anonymous:false});
    if(url===authOrigin+"/rest/v1/rpc/lcm_admin_session_valid")return Response.json(active);
    assert.equal(url,authOrigin+"/rest/v1/rpc/lcm_prod_draft_v1");const x=JSON.parse(opt.body),q=JSON.parse(x.p_request);
    assert.equal(x.p_proof,createHmac("sha256",secret).update(x.p_request).digest("hex"));assert.equal(q.kind,prod.TARGET.proofKind);assert.equal(q.actor,user);assert.equal(q.session,session);assert.equal(q.snapshotDigest,snapshot.snapshotDigest);assert.equal(q.issuedAt,1000);assert(!opt.body.includes(secret));
    return Response.json(active?db(q):{status:"forbidden"});
   }};
  return createDevAccessHttp({access,admin});
 }
 const h=handler();
 const call=(route,body={},headers={},enabled=true)=>(enabled?h:handler(false))(new Request(origin+route,{method:"POST",headers:{Origin:origin,Authorization:"Bearer "+bearer(),"Content-Type":"application/json","Cf-Access-Jwt-Assertion":accessToken(),...headers},body:JSON.stringify(body)}));
 const getRaw=(path,content)=>JSON.stringify({kind:"institutional-prod-editorial-request-v1",...Object.fromEntries(["repository","repositoryId","environment","schema","baseRevision","snapshotDigest"].map(k=>[k,snapshot[k]])),path,content:JSON.stringify(content)});
 return {tmp,html,browserAssets,h,snapshot,rows,calls,call,getRaw,accessToken,disable:()=>{active=false;},cleanup:()=>fs.rmSync(tmp,{recursive:true,force:true})};
}
module.exports={build,origin,bearer,accessToken,authOrigin,syntheticJwk:jwk};
