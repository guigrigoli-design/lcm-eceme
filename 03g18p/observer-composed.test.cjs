"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),{createHash,createHmac}=require("node:crypto"),fs=require("node:fs"),path=require("node:path");
const {composeObserver}=require("./observer-composed.cjs");
const {createReviewGate}=require("../tools/content-review/gate.cjs");
const {REVISION:BASE}=require("../03g17/publication-canonical-reader.cjs");
const AUTH="https://myfgimscxvczmkhxunij.supabase.co",GH="https://api.github.com/repos/guigrigoli-design/lcm-eceme";
const USER=AUTH+"/auth/v1/user",SESSION=AUTH+"/rest/v1/rpc/lcm_admin_session_valid",INSPECT=AUTH+"/rest/v1/rpc/lcm_dev_publication_v1",HEAD=GH+"/git/ref/heads/main";
const NOW=Date.parse("2027-01-01T16:00:00Z")/1000,USER_ID="00000000-0000-4000-8000-000000000001",SESSION_ID="00000000-0000-4000-8000-000000000002";
const D="a".repeat(64),SECRET="b".repeat(64),KEY="sb_publishable_fixture_only_01234567890",PAT="github_pat_"+"FixtureOnlyNotReal0123456789".repeat(2);
const actor={userId:USER_ID,sessionId:SESSION_ID,role:"administrator",aal:"aal2",active:true,sessionValid:true};
const encode=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
const jwt=(overrides={},header={alg:"ES256"})=>encode(header)+"."+encode({iss:AUTH+"/auth/v1",aud:"authenticated",role:"authenticated",aal:"aal2",is_anonymous:false,sub:USER_ID,session_id:SESSION_ID,iat:NOW-100,exp:NOW+100,...overrides})+".fixtureSignature";
const local=p=>JSON.parse(fs.readFileSync(path.resolve(__dirname,"..",p),"utf8"));
const assets=local("scripts/public-assets.json").filter(x=>typeof x==="string"&&/^[a-z0-9_-]+\.png$/.test(x));
async function fixture(file="data_news.json",state="submitted",eligible=false){
 const rows=local(file),after=structuredClone(rows);after[0].desc.pt+=" [ensaio integrado 03G.18P]";
 const content=JSON.stringify(after),snap={sha:BASE,rows,assets};
 const gate=createReviewGate({verifySession:async()=>actor,readSnapshot:async()=>snap,readHead:async()=>BASE});
 const plan=await gate.prepare({bearer:jwt(),raw:JSON.stringify({path:file,baseSha:BASE,content})});
 const history=[{operation:"submitted",at:"2027-01-01T15:00:00Z",actorRole:"author"},...(state==="submitted"?[]:[{operation:state,at:"2027-01-01T15:01:00Z",actorRole:"reviewer"}])];
 const response={status:"inspected",digest:D,planDigest:plan.digest,contentDigest:createHash("sha256").update(content).digest("hex"),path:file,baseSha:BASE,version:1,state,own:true,eligible,content,history};
 const counts={},calls=[],f={response,counts,calls,bearer:jwt(),mutate:{}};
 const config={mode:"dev-inspection-only-v1",authOrigin:AUTH,publishableKey:KEY,secret:SECRET,readToken:PAT,now:()=>NOW,request:async(url,o)=>{
  counts[url]=(counts[url]||0)+1;calls.push(url);assert.equal(o.redirect,"manual");assert.equal(o.cache,"no-store");
  const h=new Headers(o.headers);
  if(url===GH||url===HEAD){assert.equal(h.get("authorization"),"Bearer "+PAT);assert.equal(h.has("apikey"),false);assert.equal(o.method,"GET");assert.equal(o.body,undefined);}
  else {assert.equal(h.get("authorization"),"Bearer "+f.bearer);assert.equal(h.get("apikey"),KEY);assert.equal(h.has("cookie"),false);}
  if(f.mutate[url])return f.mutate[url](counts[url],o);
  if(url===USER){assert.equal(o.method,"GET");return Response.json({id:USER_ID,is_anonymous:false,user_metadata:{role:"researcher"}});}
  if(url===SESSION){assert.equal(o.method,"POST");assert.equal(o.body,"{}");return Response.json(true);}
  if(url===GH)return Response.json({id:1137151282,full_name:"guigrigoli-design/lcm-eceme",private:false,default_branch:"main"});
  if(url===HEAD)return Response.json({ref:"refs/heads/main",object:{type:"commit",sha:BASE}});
  if(url===INSPECT){assert.equal(o.method,"POST");const b=JSON.parse(o.body),s=JSON.parse(b.p_request);assert.deepEqual(s,{kind:"lcm-dev-publication-v1",actor:USER_ID,session:SESSION_ID,issuedAt:NOW,op:"inspect",baseSha:BASE,digest:D});assert.equal(b.p_proof,createHmac("sha256",SECRET).update(b.p_request).digest("hex"));return Response.json(response);}
  assert.fail("unexpected network route");
 }};
 f.config=config;f.inspect=()=>composeObserver(config).inspect({bearer:f.bearer,proposalDigest:D});return f;
}
for(const [file,state,eligible] of [["data_news.json","submitted",true],["data_events.json","approved",false],["data_events.json","rejected",false],["data_news.json","approved",true]])test("pinned real adapters "+file+" "+state+" "+eligible,async()=>{
 const f=await fixture(file,state,eligible),o=composeObserver(f.config);assert.deepEqual(Object.keys(o),["inspect"]);assert.equal(f.calls.length,0);
 const r=await o.inspect({bearer:f.bearer,proposalDigest:D});assert.equal(r.state,state);assert.equal(r.changeCount,1);assert.equal(r.currentApprovedObserved,eligible&&state==="approved");
 for(const k of ["publicationEnabled","writeEnabled","mergeEnabled","deployEnabled","retryAllowed","independentHumanReviewConfirmed"])assert.equal(r[k],false);
 for(const k of ["content","confirmation","actor","userId","sessionId","bearer","secret","readToken"])assert.ok(!Object.hasOwn(r,k));
 assert.equal(f.counts[INSPECT],1);assert.equal(f.counts[GH],1);assert.equal(f.counts[HEAD],3);assert.equal(f.counts[USER],8);assert.equal(f.counts[SESSION],8);assert.equal(f.calls.length,21);assert.equal(f.calls.length,Object.values(f.counts).reduce((a,b)=>a+b,0));
 console.log("03G18P resource counts",JSON.stringify({user:f.counts[USER],session:f.counts[SESSION],identity:f.counts[GH],head:f.counts[HEAD],inspect:f.counts[INSPECT],total:f.calls.length}));
});
for(const [name,v] of [["AAL1",{aal:"aal1"}],["expired",{exp:NOW}],["anonymous",{is_anonymous:true}],["another issuer",{iss:"https://example.invalid/auth/v1"}],["another audience",{aud:"anon"}],["invalid session",{session_id:"bad"}]])test("actual verifier denies "+name,async()=>{const f=await fixture();f.bearer=jwt(v);await assert.rejects(f.inspect(),/FORBIDDEN/);assert.equal(f.calls.length,0);});
for(const [name,url,send] of [["JWT rejected",USER,()=>new Response("",{status:401})],["mismatched identity",USER,()=>Response.json({id:SESSION_ID,is_anonymous:false})],["inactive/revoked session",SESSION,()=>Response.json(false)],["truthy string is not authorization",SESSION,()=>Response.json("true")],["auth redirect",USER,()=>Response.redirect("https://example.invalid")],["admin RPC redirect",SESSION,()=>Response.redirect("https://example.invalid")]])test("actual verifier denies "+name,async()=>{const f=await fixture();f.mutate[url]=send;await assert.rejects(f.inspect(),/FORBIDDEN/);assert.equal(f.counts[INSPECT]||0,0);assert.equal(f.counts[GH]||0,0);});
test("server rejects revived metadata-only privilege",async()=>{const f=await fixture();f.mutate[USER]=()=>Response.json({id:USER_ID,is_anonymous:false,user_metadata:{role:"administrator"},app_metadata:{role:"administrator"}});f.mutate[SESSION]=()=>Response.json(false);await assert.rejects(f.inspect(),/FORBIDDEN/);assert.equal(f.counts[INSPECT]||0,0);});
test("revocation after inspect discards response",async()=>{const f=await fixture();f.mutate[SESSION]=()=>Response.json(!f.counts[INSPECT]);await assert.rejects(f.inspect(),/FORBIDDEN/);assert.equal(f.counts[INSPECT],1);});
test("head changed before inspect",async()=>{const f=await fixture();f.mutate[HEAD]=()=>Response.json({ref:"refs/heads/main",object:{type:"commit",sha:"0".repeat(40)}});await assert.rejects(f.inspect(),/STALE_BASE/);assert.equal(f.counts[INSPECT]||0,0);});
test("head changed after inspect",async()=>{const f=await fixture();f.mutate[HEAD]=()=>Response.json({ref:"refs/heads/main",object:{type:"commit",sha:f.counts[INSPECT]?"0".repeat(40):BASE}});await assert.rejects(f.inspect(),/STALE_BASE/);assert.equal(f.counts[INSPECT],1);});
for(const [name,url,send] of [["wrong repo",GH,()=>Response.json({id:1,full_name:"guigrigoli-design/lcm-eceme",private:false,default_branch:"main"})],["rate limit",HEAD,()=>new Response("",{status:429})],["canonical redirect",HEAD,()=>Response.redirect("https://example.invalid")]])test("reader fails closed "+name,async()=>{const f=await fixture();f.mutate[url]=send;await assert.rejects(f.inspect(),/CANONICAL_UNCONFIRMED/);assert.equal(f.counts[INSPECT]||0,0);});
test("inspect timeout does not replay",async()=>{const f=await fixture();f.mutate[INSPECT]=()=>{throw Error("synthetic timeout");};await assert.rejects(f.inspect(),/OBSERVATION_UNCONFIRMED/);assert.equal(f.counts[INSPECT],1);});
test("plan mismatch stops metadata return",async()=>{const f=await fixture();f.response.planDigest="c".repeat(64);await assert.rejects(f.inspect(),/PLAN_MISMATCH/);assert.equal(f.counts[INSPECT],1);});
for(const [name,change] of [["PROD origin",c=>c.authOrigin="https://project-prod.supabase.co"],["wrong mode",c=>c.mode="production"],["secret key",c=>c.publishableKey="sb_secret_fixture"],["classic token",c=>c.readToken="ghp_fixture"],["missing token",c=>delete c.readToken],["injected verifier",c=>c.verifySession=async()=>actor],["default transport",c=>delete c.request]])test("config rejects "+name,async()=>{const f=await fixture();change(f.config);assert.throws(()=>composeObserver(f.config),/COMPOSITION_CONFIGURATION_REQUIRED/);assert.equal(f.calls.length,0);});
test("write operation cannot be requested",async()=>{const f=await fixture(),o=composeObserver(f.config);await assert.rejects(o.inspect({bearer:f.bearer,proposalDigest:D,op:"review"}),/INVALID_REQUEST/);assert.equal(f.calls.length,0);});
