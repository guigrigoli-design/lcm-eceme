"use strict";
// Only assembled inside the hash-verified private stage. No listener, browser
// assets, deployment, default fetch, database credentials or write methods.
const {createDevObserver}=require("../03g18o/dev-observer.cjs");
const {createDevSessionVerifier}=require("./private-runtime/dev-session-verifier.cjs");
const {createCanonicalReader,fineGrainedToken,REVISION}=require("../03g17/publication-canonical-reader.cjs");
const embedded=require("../03g17/publication-canonical-reader-pins.cjs");
const AUTH="https://myfgimscxvczmkhxunij.supabase.co";
const GH="https://api.github.com/repos/guigrigoli-design/lcm-eceme";
const USER=AUTH+"/auth/v1/user", SESSION=AUTH+"/rest/v1/rpc/lcm_admin_session_valid", INSPECT=AUTH+"/rest/v1/rpc/lcm_dev_publication_v1";
const DIG=/^[a-f0-9]{64}$/;
const exact=(o,k)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const fail=c=>{throw Object.assign(Error(c),{code:c});};
function composeObserver(c){
 if(!exact(c,["mode","authOrigin","publishableKey","secret","readToken","request","now"])||c.mode!=="dev-inspection-only-v1"||c.authOrigin!==AUTH||!/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(c.publishableKey||"")||!DIG.test(c.secret||"")||!fineGrainedToken(c.readToken)||typeof c.request!=="function"||typeof c.now!=="function")fail("COMPOSITION_CONFIGURATION_REQUIRED");
 const {publishableKey,secret,readToken,request,now}=Object.freeze({...c});
 function base(o){
  if(!o||o.redirect!=="manual"||o.cache!=="no-store"||!o.signal||!o.headers||typeof o.headers!=="object")fail("TRANSPORT_DENIED");
  const h=new Headers(o.headers);if(h.has("cookie")||h.has("proxy-authorization"))fail("TRANSPORT_DENIED");return h;
 }
 async function dev(url,o){
  const h=base(o),authorization=h.get("authorization");
  if(h.get("apikey")!==publishableKey||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization||"")||authorization==="Bearer "+readToken)fail("TRANSPORT_DENIED");
  if(url===USER){if(o.method!=="GET"||o.body!==undefined)fail("TRANSPORT_DENIED");}
  else if(url===SESSION){if(o.method!=="POST"||o.body!=="{}")fail("TRANSPORT_DENIED");}
  else if(url===INSPECT){
   if(o.method!=="POST"||typeof o.body!=="string")fail("TRANSPORT_DENIED");
   try{const b=JSON.parse(o.body),s=JSON.parse(b.p_request);if(!exact(b,["p_request","p_proof"])||!DIG.test(b.p_proof)||!exact(s,["kind","actor","session","issuedAt","op","baseSha","digest"])||s.op!=="inspect"||s.kind!=="lcm-dev-publication-v1"||s.baseSha!==REVISION||!DIG.test(s.digest))fail("TRANSPORT_DENIED");}catch{fail("TRANSPORT_DENIED");}
  }else fail("TRANSPORT_DENIED");
  return request(url,o);
 }
 async function github(url,o){
  const h=base(o);
  // Embedded, hash-checked public files: only repository identity and main ref
  // need the network; no arbitrary contents, branch, path or method.
  if(![GH,GH+"/git/ref/heads/main"].includes(url)||o.method!=="GET"||o.body!==undefined||h.has("apikey")||h.get("authorization")!=="Bearer "+readToken)fail("TRANSPORT_DENIED");
  return request(url,o);
 }
 const verifySession=createDevSessionVerifier({mode:"development",origin:AUTH,publishableKey,request:dev,now});
 const canonical=createCanonicalReader({request:github,embedded,readToken});
 return createDevObserver({mode:c.mode,authOrigin:AUTH,publishableKey,secret,verifySession,readHead:canonical.readHead,readCanonicalSnapshot:canonical.readCanonicalSnapshot,request:dev,now});
}
module.exports={composeObserver};
