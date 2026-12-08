import {test} from "node:test";
import assert from "node:assert/strict";
import {createInviteHandler} from "../supabase/functions/lcm-invite/handler.mjs";
const origin="http://127.0.0.1:4173",valid={email:"Researcher@example.invalid",displayName:"Synthetic researcher",role:"researcher",domainId:1};
const authorized={id:"admin",sessionId:"synthetic-session",role:"administrator",aal:"aal2",accessGranted:true};
function fixture({actor=authorized,failInvite=false,failProfile=false,reauthorize,revokedAt=2,throwAt=0,limited=false,allowedRecipient=null}={}){
 const calls=[],failures=[],bindings=[];let n=0;
 const h=createInviteHandler({origin,allowedRecipient,authorize:async()=>{n++;if(n===throwAt)throw Error('auth unavailable');return n===revokedAt&&reauthorize!==undefined?reauthorize:actor;},invite:async email=>{calls.push(["invite",email]);if(failInvite)throw Error("smtp");return {id:"new-user"};},reserve:async(actor,session)=>{bindings.push(["reserve",actor,session]);return limited?null:"attempt-1";},markFailed:async(...args)=>{failures.push(args);},createProfile:async(p,by,attempt,session)=>{bindings.push(["complete",by,attempt,session]);calls.push(["profile",p,by]);if(failProfile)throw Error("db");}});
 return {calls,failures,bindings,raw:req=>h(req),send:(input=valid,{method="POST",token="test",requestOrigin=origin}={})=>h(new Request(origin+"/invite",{method,headers:{origin:requestOrigin,...(token?{authorization:"Bearer "+token}:{}),"content-type":"application/json"},...(method==="POST"?{body:JSON.stringify(input)}:{})}))};
}
test("administrator AAL2 can invite researcher",async()=>{const f=fixture(),r=await f.send();assert.equal(r.status,201);assert.deepEqual(f.calls,[["invite","researcher@example.invalid"],["profile",{user_id:"new-user",display_name:"Synthetic researcher",role:"researcher",domain_id:1,active:true},"admin"]]);});
test("admin can invite coordinator with valid domain",async()=>{const f=fixture();assert.equal((await f.send({...valid,role:"coordinator",domainId:2})).status,201);});
test("anonymous denied before side effects",async()=>{const f=fixture();assert.equal((await f.send(valid,{token:""})).status,401);assert.equal(f.calls.length,0);});
for(const actor of [null,{...authorized,role:"researcher"},{...authorized,role:"coordinator"},{...authorized,aal:"aal1"},{...authorized,accessGranted:false}]){
 test("unauthorized actor denied: "+JSON.stringify(actor),async()=>{const f=fixture({actor});assert.equal((await f.send()).status,403);assert.equal(f.calls.length,0);});
}
test("revoked actor on recheck cannot send invite",async()=>{const f=fixture({reauthorize:null});assert.equal((await f.send()).status,403);assert.equal(f.calls.length,0);});
for(const input of [{...valid,role:"administrator"},{...valid,domainId:4},{...valid,redirectTo:"https://elsewhere.invalid"},{...valid,active:false},{...valid,email:"bad"},{...valid,displayName:""}]){
 test("reject invalid or privileged input "+JSON.stringify(input),async()=>{const f=fixture();assert.equal((await f.send(input)).status,400);assert.equal(f.calls.length,0);});
}
test("wrong origin rejected",async()=>{const f=fixture();assert.equal((await f.send(valid,{requestOrigin:"https://elsewhere.invalid"})).status,403);assert.equal(f.calls.length,0);});
test("GET rejected",async()=>{const f=fixture();assert.equal((await f.send(valid,{method:"GET"})).status,405);});
test("invite failure leaves no profile",async()=>{const f=fixture({failInvite:true});assert.equal((await f.send()).status,502);assert.equal(f.calls.length,1);});
test("partial failure returns reconciliation, never success",async()=>{const f=fixture({failProfile:true});const r=await f.send();assert.equal(r.status,503);assert.equal((await r.json()).code,"invitation_requires_reconciliation");});

test("rate limit prevents sending",async()=>{const f=fixture({limited:true});assert.equal((await f.send()).status,429);assert.equal(f.calls.length,0);});

test("revocation after reservation denies email and marks failed",async()=>{const f=fixture({reauthorize:null,revokedAt:3});assert.equal((await f.send()).status,403);assert.equal(f.calls.length,0);assert.deepEqual(f.failures,[["attempt-1","admin",null,"failed"]]);});
test("authorization service failure after reservation fails closed",async()=>{const f=fixture({throwAt:3});assert.equal((await f.send()).status,503);assert.equal(f.calls.length,0);assert.deepEqual(f.failures,[["attempt-1","admin",null,"failed"]]);});
test("revocation during delivery prevents profile and marks reconciliation",async()=>{const f=fixture({reauthorize:null,revokedAt:4});const r=await f.send();assert.equal(r.status,503);assert.equal((await r.json()).code,"invitation_requires_reconciliation");assert.deepEqual(f.calls,[["invite","researcher@example.invalid"]]);assert.deepEqual(f.failures,[["attempt-1","admin","new-user","reconciliation"]]);});
test("authorization failure during delivery prevents profile and marks reconciliation",async()=>{const f=fixture({throwAt:4});const r=await f.send();assert.equal(r.status,503);assert.deepEqual(f.calls,[["invite","researcher@example.invalid"]]);assert.deepEqual(f.failures,[["attempt-1","admin","new-user","reconciliation"]]);});

const rawRequest=(body,headers={})=>new Request(origin+"/invite",{method:"POST",headers:{origin,authorization:"Bearer test","content-type":"application/json",...headers},body,...(body instanceof ReadableStream?{duplex:"half"}:{})});
test("declared oversized body rejected before consuming it",async()=>{const f=fixture();const r=await f.raw(rawRequest(JSON.stringify(valid),{"content-length":"4097"}));assert.equal(r.status,413);assert.equal(f.calls.length,0);assert.equal(f.failures.length,0);});
test("chunked oversized body is rejected and stream cancelled",async()=>{const f=fixture();let chunks=0,cancelled=false;const stream=new ReadableStream({pull(c){chunks++;c.enqueue(new Uint8Array(2048).fill(65));},cancel(){cancelled=true;}});const r=await f.raw(rawRequest(stream));assert.equal(r.status,413);assert.equal(f.calls.length,0);assert.equal(cancelled,true);assert.ok(chunks<6);});
test("byte limit rejects multibyte JSON even below character limit",async()=>{const f=fixture();const payload=JSON.stringify({...valid,displayName:"é".repeat(2100)});assert.ok(payload.length<4096);assert.equal((await f.raw(rawRequest(payload))).status,413);assert.equal(f.calls.length,0);});
test("invalid UTF-8 rejected without side effects",async()=>{const f=fixture();const r=await f.raw(rawRequest(new Uint8Array([0xc3,0x28])));assert.equal(r.status,400);assert.equal(f.calls.length,0);});
test("non-JSON media type rejected",async()=>{const f=fixture();assert.equal((await f.raw(rawRequest(JSON.stringify(valid),{"content-type":"text/plain"}))).status,415);assert.equal(f.calls.length,0);});
test("valid UTF-8 and content-type with charset accepted",async()=>{const f=fixture();const r=await f.raw(rawRequest(JSON.stringify({...valid,displayName:"Pesquisador João"}),{"content-type":"application/json; charset=utf-8"}));assert.equal(r.status,201);assert.equal(f.calls[1][1].display_name,"Pesquisador João");});

test("missing session identifier denied",async()=>{const f=fixture({actor:{...authorized,sessionId:null}});assert.equal((await f.send()).status,403);assert.equal(f.calls.length,0);});
test("different session on recheck denied before reservation",async()=>{const f=fixture({reauthorize:{...authorized,sessionId:"another-session"}});assert.equal((await f.send()).status,403);assert.equal(f.bindings.length,0);});
test("same original session bound to reserve and complete",async()=>{const f=fixture();assert.equal((await f.send()).status,201);assert.deepEqual(f.bindings,[["reserve","admin","synthetic-session"],["complete","admin","attempt-1","synthetic-session"]]);});
test("session change during delivery fails closed",async()=>{const f=fixture({reauthorize:{...authorized,sessionId:"another-session"},revokedAt:4});assert.equal((await f.send()).status,503);assert.deepEqual(f.failures,[["attempt-1","admin","new-user","reconciliation"]]);});
test("session identifier in request body rejected",async()=>{const f=fixture();assert.equal((await f.send({...valid,sessionId:"another-session"})).status,400);assert.equal(f.bindings.length,0);});

test("missing Origin denied before side effects",async()=>{const f=fixture();const r=await f.raw(new Request(origin+"/invite",{method:"POST",headers:{authorization:"Bearer test","content-type":"application/json"},body:JSON.stringify(valid)}));assert.equal(r.status,403);assert.equal(f.bindings.length,0);});
test("restricted recipient rejected before reservation",async()=>{const f=fixture({allowedRecipient:"approved@example.invalid"});const r=await f.send();assert.equal(r.status,403);assert.equal((await r.json()).code,"invite_recipient_not_allowed");assert.equal(f.bindings.length,0);});
test("restricted recipient can be invited after normal authorization",async()=>{const f=fixture({allowedRecipient:"researcher@example.invalid"});assert.equal((await f.send()).status,201);});
