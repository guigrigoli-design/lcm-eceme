"use strict";
// Synthetic HTTP only. Actual pinned Access verifier validates a generated RSA signature.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),{generateKeyPairSync,sign,createHash,createHmac}=require("node:crypto");
const {createReviewGate}=require("../tools/content-review/gate.cjs"),{REVISION:BASE}=require("../03g17/publication-canonical-reader.cjs");
const {ORIGIN,AUTH,ROUTE,ENABLE}=require("./observer-http.cjs"),{mountObserver}=require("./observer-worker.cjs");
const NOW=Date.parse("2027-01-01T16:00:00Z")/1000,D="a".repeat(64),SECRET="b".repeat(64),KEY="sb_publishable_fixture_only_01234567890",PAT="github_pat_"+"FixtureOnlyNotReal0123456789".repeat(2);
const GH="https://api.github.com/repos/guigrigoli-design/lcm-eceme",TEAM="https://synthetic.cloudflareaccess.com",AUD="a".repeat(64),EMAIL="fixture@example.invalid",JWKS=TEAM+"/cdn-cgi/access/certs",USER=AUTH+"/auth/v1/user",SESSION=AUTH+"/rest/v1/rpc/lcm_admin_session_valid",INSPECT=AUTH+"/rest/v1/rpc/lcm_dev_publication_v1",HEAD=GH+"/git/ref/heads/main";
const userId="00000000-0000-4000-8000-000000000001",sessionId="00000000-0000-4000-8000-000000000002",actor={userId,sessionId,role:"administrator",aal:"aal2",active:true,sessionValid:true};
const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
const bearer=(c={})=>enc({alg:"ES256"})+"."+enc({iss:AUTH+"/auth/v1",aud:"authenticated",role:"authenticated",aal:"aal2",is_anonymous:false,sub:userId,session_id:sessionId,iat:NOW-100,exp:NOW+100,...c})+".fixtureSignature";
const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048}),jwk={...publicKey.export({format:"jwk"}),kid:"fixture-key",alg:"RS256",use:"sig"};
function access(c={},h={}){const raw=enc({alg:"RS256",typ:"JWT",kid:jwk.kid,...h})+"."+enc({iss:TEAM,aud:[AUD],type:"app",sub:"fixture-user",email:EMAIL,iat:NOW-100,nbf:NOW-100,exp:NOW+100,...c});return raw+"."+sign("RSA-SHA256",Buffer.from(raw),privateKey).toString("base64url");}
const local=p=>JSON.parse(fs.readFileSync(path.resolve(__dirname,"..",p),"utf8"));
async function fixture(file="data_news.json",state="approved",eligible=false){
 const rows=local(file),assets=local("scripts/public-assets.json").filter(x=>typeof x==="string"&&/^[a-z0-9_-]+\.png$/.test(x)),after=structuredClone(rows);after[0].desc.pt+=" [teste 03G.18Q]";
 const content=JSON.stringify(after),gate=createReviewGate({verifySession:async()=>actor,readSnapshot:async()=>({sha:BASE,rows,assets}),readHead:async()=>BASE});
 const plan=await gate.prepare({bearer:bearer(),raw:JSON.stringify({path:file,baseSha:BASE,content})}),history=[{operation:"submitted",at:"2027-01-01T15:00:00Z",actorRole:"author"},...(state==="submitted"?[]:[{operation:state,at:"2027-01-01T15:01:00Z",actorRole:"reviewer"}])];
 const result={status:"inspected",digest:D,planDigest:plan.digest,contentDigest:createHash("sha256").update(content).digest("hex"),path:file,baseSha:BASE,version:1,state,own:true,eligible,content,history};
 const f={calls:[],base:[],mutate:{},time:NOW,result};
 const request=async(url,o)=>{
  const h=new Headers(o.headers);f.calls.push(url);assert.equal(o.redirect,"manual");assert.equal(o.cache,"no-store");for(const k of ["cookie","cf-access-jwt-assertion","cf-access-authenticated-user-email","proxy-authorization"])assert.equal(h.has(k),false);
  if(url===JWKS){assert.deepEqual([...h.keys()],["accept"]);assert.equal(o.method,"GET");}
  else if(url===GH||url===HEAD){assert.equal(h.get("authorization"),"Bearer "+PAT);assert.equal(h.has("apikey"),false);assert.equal(o.method,"GET");}
  else{assert.equal(h.get("authorization"),"Bearer "+bearer());assert.equal(h.get("apikey"),KEY);}
  if(f.mutate[url])return f.mutate[url](url,o);
  if(url===JWKS)return Response.json({keys:[jwk]});
  if(url===USER)return Response.json({id:userId,is_anonymous:false});
  if(url===SESSION){assert.equal(o.body,"{}");return Response.json(true);}
  if(url===GH)return Response.json({id:1137151282,full_name:"guigrigoli-design/lcm-eceme",private:false,default_branch:"main"});
  if(url===HEAD)return Response.json({ref:"refs/heads/main",object:{type:"commit",sha:BASE}});
  if(url===INSPECT){const b=JSON.parse(o.body),q=JSON.parse(b.p_request);assert.equal(q.op,"inspect");assert.equal(q.digest,D);assert.equal(b.p_proof,createHmac("sha256",SECRET).update(b.p_request).digest("hex"));return Response.json(result);}
  throw Error("Unexpected transport");
 };
 f.env={LCM_DEV_OBSERVER_MODE:ENABLE,LCM_DEV_PUBLISHABLE_KEY:KEY,LCM_DEV_PUBLICATION_HMAC_SECRET:SECRET,LCM_DEV_DRAFT_HMAC_SECRET:"c".repeat(64),LCM_DEV_CANONICAL_GITHUB_READ_TOKEN:PAT,LCM_ACCESS_TEAM_ORIGIN:TEAM,LCM_ACCESS_AUDIENCE:AUD,LCM_ACCESS_ALLOWED_EMAIL:EMAIL};
 f.worker=mountObserver({fetch:async(req,env,ctx)=>{f.base.push({req,env,ctx});return Response.json({prior:true});}},{request,now:()=>f.time});
 f.call=({route=ROUTE,method="POST",headers={},raw=JSON.stringify({proposalDigest:D}),env=f.env}={})=>f.worker.fetch(new Request(ORIGIN+route,{method,headers:{Origin:ORIGIN,Authorization:"Bearer "+bearer(),"Content-Type":"application/json","Cf-Access-Jwt-Assertion":access(),Cookie:"CF_Authorization=synthetic; other=synthetic","Cf-Access-Authenticated-User-Email":"forged@example.invalid",...headers},...(["GET","HEAD"].includes(method)?{}:{body:raw,duplex:"half"})}),env,{fixture:true});
 return f;
}
module.exports={fixture,bearer,access,D,ORIGIN,AUTH,ROUTE,ENABLE,JWKS,USER,SESSION,INSPECT,HEAD,GH,NOW};
