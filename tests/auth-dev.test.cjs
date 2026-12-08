const {test}=require("node:test"),assert=require("node:assert/strict");
const {createAuthController}=require("../js/lcm-auth.js");
function fixture({role="researcher",aal="aal1",profile=true,fail=false,verified=false,identity="u",granted=true,pending=[],unenrollFails=false,emitSignedOut=false}={}){
 let signed=false,level=aal,reset=false,updated=false,logout=false;const removed=[];let enrolls=0,controller;
 const ok=data=>({data,error:null});
 const client={auth:{
 signInWithPassword:async()=>fail?{error:{}}:(signed=true,ok({})),getUser:async()=>ok({user:signed?{id:"u"}:null}),
 signOut:async()=>{signed=false;logout=true;if(emitSignedOut)controller.signedOut();return ok({});},
 resetPasswordForEmail:async()=>{reset=true;return ok({});},updateUser:async()=>{updated=true;return ok({});},
 mfa:{getAuthenticatorAssuranceLevel:async()=>ok({currentLevel:level,nextLevel:verified?"aal2":level}),listFactors:async()=>ok({all:pending,totp:verified?[{id:"f",status:"verified"}]:[]}),unenroll:async({factorId})=>unenrollFails?{error:{code:"denied"}}:(removed.push(factorId),ok({id:factorId})),enroll:async()=>{enrolls++;return ok({id:"new",totp:{secret:"synthetic"}});},challengeAndVerify:async({code})=>code==="123456"?(level="aal2",ok({})):{error:{}}}},
 rpc:async()=>ok(profile?[{user_id:identity,display_name:"Synthetic",role,access_granted:granted&&(role!=="administrator"||level==="aal2"),mfa_required:role==="administrator"&&level!=="aal2"}]:[])};
 controller=createAuthController(client);return {a:controller,flags:()=>({reset,updated,logout,removed,enrolls})};
}
const login=a=>a.login("TEST@example.invalid","synthetic");
test("researcher valid access",async()=>{const {a}=fixture();await login(a);assert.equal(a.state.phase,"authorized");});
test("invalid credentials denied",async()=>{const {a}=fixture({fail:true});await login(a);assert.equal(a.state.phase,"login");assert.ok(a.state.error);});
test("no profile denied",async()=>{const {a,flags}=fixture({profile:false});await login(a);assert.equal(a.state.phase,"login");assert.ok(flags().logout);});
test("mismatched identity denied",async()=>{const {a}=fixture({identity:"other"});await login(a);assert.equal(a.state.phase,"login");});
test("admin must enroll MFA",async()=>{const {a}=fixture({role:"administrator"});await login(a);assert.equal(a.state.phase,"enroll");await a.startMfa();assert.equal(a.state.phase,"challenge");assert.ok(a.state.secret);await a.verify("000000");assert.equal(a.state.phase,"challenge");await a.verify("123456");assert.equal(a.state.phase,"authorized");assert.equal(a.state.secret,"");});
test("admin existing factor requires verification",async()=>{const {a}=fixture({role:"administrator",verified:true});await login(a);assert.equal(a.state.phase,"challenge");assert.equal(a.state.factorId,"f");await a.verify("123456");assert.equal(a.state.phase,"authorized");});
test("researcher with enabled factor challenged",async()=>{const {a}=fixture({verified:true});await login(a);assert.equal(a.state.phase,"challenge");});
test("server denied access fails closed",async()=>{const {a}=fixture({granted:false});await login(a);assert.equal(a.state.phase,"login");});
test("logout clears profile",async()=>{const {a,flags}=fixture();await login(a);await a.logout();assert.equal(a.state.profile,null);assert.ok(flags().logout);});
test("password recovery generic",async()=>{const {a,flags}=fixture();await a.recover("test@example.invalid","https://example.invalid/auth");assert.ok(flags().reset);assert.equal(a.state.phase,"login");});
test("password setup requires phase and minimum length",async()=>{const {a,flags}=fixture();await a.setPassword("long-test-password");assert.equal(flags().updated,false);a.passwordSetup();await a.setPassword("short");assert.equal(flags().updated,false);await a.setPassword("long-test-password");assert.ok(flags().updated);assert.equal(a.state.phase,"login");});

test("restart removes only unverified LCM TOTP",async()=>{const {a,flags}=fixture({role:"administrator",pending:[{id:"old",factor_type:"totp",status:"unverified",friendly_name:"LCM"},{id:"keep",factor_type:"totp",status:"verified",friendly_name:"LCM"},{id:"other",factor_type:"totp",status:"unverified",friendly_name:"other"},{id:"phone",factor_type:"phone",status:"unverified",friendly_name:"LCM"}]});await login(a);await a.startMfa();assert.deepEqual(flags().removed,["old"]);assert.equal(flags().enrolls,1);assert.equal(a.state.phase,"challenge");});
test("failed pending removal fails closed",async()=>{const {a,flags}=fixture({role:"administrator",pending:[{id:"old",factor_type:"totp",status:"unverified",friendly_name:"LCM"}],unenrollFails:true});await login(a);await a.startMfa();assert.equal(flags().enrolls,0);assert.equal(a.state.phase,"enroll");assert.equal(a.state.secret,"");});

test("internal Auth SIGNED_OUT event preserves denied-profile message",async()=>{const {a}=fixture({profile:false,emitSignedOut:true});await login(a);assert.equal(a.state.phase,"login");assert.equal(a.state.profile,null);assert.equal(a.state.error,"Acesso não autorizado.");});
test("internal Auth SIGNED_OUT event preserves deliberate logout",async()=>{const {a}=fixture({emitSignedOut:true});await login(a);await a.logout();assert.equal(a.state.phase,"login");assert.equal(a.state.profile,null);assert.equal(a.state.error,"");});
test("external SIGNED_OUT clears authorized profile",async()=>{const {a}=fixture();await login(a);a.signedOut();assert.equal(a.state.phase,"login");assert.equal(a.state.profile,null);});
