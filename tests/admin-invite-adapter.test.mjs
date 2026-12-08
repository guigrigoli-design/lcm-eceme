import {test} from "node:test";
import assert from "node:assert/strict";
import {createInviteAdapters} from "../supabase/functions/lcm-invite/adapter.mjs";
const id="51000000-0000-4000-8000-000000000001",session="52000000-0000-4000-8000-000000000001",subject="51000000-0000-4000-8000-000000000003";
function fixture({claims={sub:id,role:"authenticated",aal:"aal2",session_id:session},claimsError=null,live=true}={}){
 const calls=[];
 const createClient=(_url,key,opts)=>key==="server-test"?{
  rpc:async(name,args)=>{calls.push([name,args]);return {data:"attempt-1",error:null};}
 }:{
  auth:{getUser:async(token)=>{assert.equal(token,"verified-token");return {data:{user:{id}},error:null};},getClaims:async(token)=>{assert.equal(token,"verified-token");return {data:{claims},error:claimsError};}},
  rpc:async(name)=>({data:name==="lcm_access_context"?[{user_id:id,role:"administrator",access_granted:true,mfa_required:false}]:live,error:null})
 };
 return {calls,adapter:createInviteAdapters({createClient,url:"https://example.invalid",publicKey:"public-test",serviceKey:"server-test",origin:"https://example.invalid"})};
}
test("verified claim supplies the exact session to both RPC v2 calls",async()=>{const {adapter,calls}=fixture();const actor=await adapter.authorize("verified-token");assert.equal(actor.sessionId,session);const attempt=await adapter.reserve(actor.id,actor.sessionId);await adapter.createProfile({user_id:subject,display_name:"Synthetic",role:"researcher",domain_id:1},actor.id,attempt,actor.sessionId);assert.deepEqual(calls,[["lcm_reserve_invite_v2",{p_actor:id,p_session:session}],["lcm_complete_invite_v2",{p_attempt:"attempt-1",p_actor:id,p_session:session,p_subject:subject,p_name:"Synthetic",p_role:"researcher",p_domain:1}]]);});
for(const [label,options] of [["invalid JWT",{claimsError:new Error("invalid")}],["wrong subject",{claims:{sub:subject,role:"authenticated",aal:"aal2",session_id:session}}],["AAL1",{claims:{sub:id,role:"authenticated",aal:"aal1",session_id:session}}],["missing session",{claims:{sub:id,role:"authenticated",aal:"aal2"}}],["revoked session",{live:false}]]){
 test(label+" denied before privileged RPC",async()=>{const {adapter,calls}=fixture(options);assert.equal(await adapter.authorize("verified-token"),null);assert.deepEqual(calls,[]);});
}
