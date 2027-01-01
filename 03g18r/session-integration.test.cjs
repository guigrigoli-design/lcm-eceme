"use strict";
// Actual institutional session bridge + actual observer panel, with VM DOM
// contract and synthetic SDK/fetch. Not a Chromium or hosted auth test.
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=process.env.LCM_18R_STAGE,qstage=process.env.LCM_18R_Q_STAGE;assert(root&&qstage);
const {fixture,bearer,access,D,ORIGIN,AUTH,ROUTE,NOW}=require(path.join(qstage,"03g18q/fixture-18r.cjs"));
const uid=JSON.parse(Buffer.from(bearer().split(".")[1],"base64url")).sub;
const read=f=>fs.readFileSync(path.join(root,"central-overlay/lcm-admin",f),"utf8");
function dom(){
 const doc={createElement(tag){return {tag,children:[],textContent:"",value:"",hidden:false,inert:false,disabled:false,dataset:{},ownerDocument:doc,attrs:{},append(n){this.children.push(n);},replaceChildren(){this.children=[];},setAttribute(k,v){this.attrs[k]=v;}};}};
 const section=doc.createElement("div"),panel=doc.createElement("div");section.append(panel);section.hidden=section.inert=panel.hidden=panel.inert=true;section.querySelector=q=>q==="#observer-read-only-panel"?panel:null;doc.getElementById=id=>id==="institutional-admin"?section:null;
 const walk=n=>[n,...n.children.flatMap(walk)];return {doc,section,panel,find:tag=>walk(panel).find(n=>n.tag===tag),text:()=>walk(panel).map(n=>n.textContent).join(" ")};
}
async function setup(t,{config={},origin=ORIGIN,initialRole="administrator",initialPhase="authorized",omitObserver=false}={}){
 const f=await fixture(),d=dom(),calls=[],posts=[],trace=[],handlers=[],controller={state:{phase:initialPhase,profile:{id:uid,role:initialRole}}};
 let aal="aal2",active=true,fetchDelay=null,sessionDelay=null,legacyInvalidated=0,unsubscribed=0,legacyBridge;
 const client={auth:{async getUser(){calls.push("user");return {data:{user:{id:uid,is_anonymous:false}}};},mfa:{async getAuthenticatorAssuranceLevel(){calls.push("aal");return {data:{currentLevel:aal}};}},async getSession(){calls.push("session");if(sessionDelay)await sessionDelay;return {data:{session:{user:{id:uid},access_token:bearer(),expires_at:NOW+100}}};},onAuthStateChange(cb){handlers.push(cb);return {data:{subscription:{unsubscribe(){unsubscribed++;}}}};}},async rpc(name){assert.equal(name,"lcm_admin_session_valid");calls.push("rpc");return {data:active};}};
 // Server-side full assembled Worker, not the old sentinel adapter.
 t.mock.method(globalThis,"fetch",async(url,o)=>{trace.push(url);return f.request(url,o);});t.mock.method(Date,"now",()=>NOW*1000);
 const {createWorker}=require(path.join(root,"tools/dev-worker/runtime.cjs")),snapshot=JSON.parse(fs.readFileSync(path.join(root,"private-server/snapshot.json")));
 const worker=createWorker(snapshot),env={...f.env,LCM_DEV_SNAPSHOT_DIGEST:snapshot.snapshotDigest,LCM_DEV_PUBLICATION_MODE:"disabled"};
 const context={document:d.doc,location:{origin},Date,LCM_DEV_AUTH:{environment:"development",url:AUTH,invitesEnabled:false,profileWritesEnabled:false,...config},LCMAdminMount:{mount({sessionProvider}){legacyBridge=sessionProvider;return {invalidate(){legacyInvalidated++;}};}},fetch:async(url,o)=>{posts.push({url,o});assert.equal(url,ROUTE);assert.equal(o.method,"POST");if(fetchDelay)await fetchDelay;return worker.fetch(new Request(ORIGIN+url,{method:"POST",headers:{...o.headers,Origin:ORIGIN,"Cf-Access-Jwt-Assertion":access()},body:o.body}),env);}};
 vm.createContext(context);vm.runInContext(read("institutional-session.js"),context);if(!omitObserver)vm.runInContext(read("observer-browser.js"),context);vm.runInContext(read("institutional-mount.js"),context);
 const mounted=context.LCMInstitutionalAdmin.mount({client,controller,localProposalMode:true});
 return {f,d,calls,posts,trace,handlers,controller,mounted,legacyBridge,legacyInvalidated:()=>legacyInvalidated,unsubscribed:()=>unsubscribed,aal:v=>aal=v,active:v=>active=v,setFetchDelay:p=>fetchDelay=p,setSessionDelay:p=>sessionDelay=p,
  event:(e,id=uid)=>handlers.forEach(fn=>fn(e,{user:{id}})),input:()=>d.find("input"),button:()=>d.find("button")};
}
async function click(x){x.input().value=D;x.input().oninput();return x.button().onclick();}
test("actual Central shares a single existing bridge and verifies all session checks",async t=>{
 const x=await setup(t);assert.equal(x.handlers.length,1);assert(x.legacyBridge);assert.equal(x.d.section.hidden,false);assert.equal(x.d.panel.hidden,false);await click(x);
 assert.deepEqual(x.calls,["user","aal","rpc","session"]);assert.equal(x.posts.length,1);assert.equal(x.trace.length,22);assert.match(x.d.text(),/Observação verificada/);assert.match(x.d.text(),/Publicação bloqueada/);assert.equal(x.d.panel.children.flatMap(n=>n.children).filter(n=>n.tag==="button").length,1);
});
test("logout during a pending request invalidates observer and legacy interface",async t=>{
 const x=await setup(t);let release;const delay=new Promise(r=>release=r);x.setFetchDelay(delay);const pending=click(x);await new Promise(r=>setImmediate(r));assert.equal(x.posts.length,1);
 x.controller.state={phase:"signed-out",profile:null};x.event("SIGNED_OUT");x.mounted.synchronize();assert(x.d.section.hidden&&x.d.panel.hidden&&x.d.panel.inert);assert.equal(x.input().value,"");release();await pending;
 assert.doesNotMatch(x.d.text(),/Observação verificada/);assert(x.legacyInvalidated()>0);
});
test("role downgrade clears already rendered observation and hides panel",async t=>{
 const x=await setup(t);await click(x);assert.match(x.d.text(),/Observação verificada/);x.controller.state.profile.role="researcher";x.mounted.synchronize();assert(x.d.section.hidden&&x.d.panel.hidden);assert.doesNotMatch(x.d.text(),/Observação verificada/);assert.equal(x.input().value,"");
});
test("AAL1 prevents browser fetch and hides Central on session failure",async t=>{
 const x=await setup(t);x.aal("aal1");await click(x);assert.deepEqual(x.calls,["user","aal"]);assert.equal(x.posts.length,0);assert(x.d.section.hidden&&x.d.panel.hidden);
});
test("inactive admin fails before token retrieval and fetch",async t=>{
 const x=await setup(t);x.active(false);await click(x);assert.deepEqual(x.calls,["user","aal","rpc"]);assert.equal(x.posts.length,0);assert(x.d.section.hidden&&x.d.panel.hidden);
});
test("a token refresh during validation invalidates stale token",async t=>{
 const x=await setup(t);let release;const delay=new Promise(r=>release=r);x.setSessionDelay(delay);const pending=click(x);await new Promise(r=>setImmediate(r));assert(x.calls.includes("session"));x.event("TOKEN_REFRESHED");release();await pending;assert.equal(x.posts.length,0);assert(x.d.panel.hidden);
});
test("non-admin initially hidden; authorized transition reuses bridge",async t=>{
 const x=await setup(t,{initialRole:"researcher"});assert(x.d.section.hidden&&x.d.panel.hidden);assert.equal(x.posts.length,0);
 x.controller.state.profile.role="administrator";x.mounted.synchronize();assert(!x.d.panel.hidden);await click(x);assert.match(x.d.text(),/Observação verificada/);assert.equal(x.handlers.length,1);
});
test("wrong environment, invitation flag, profile writes or origin leave observer unmounted",async t=>{
 // one fixture per nested case to keep global synthetic fetch mocks scoped
 for(const [name,opts] of [["wrong environment",{config:{environment:"production-candidate"}}],["invites",{config:{invitesEnabled:true}}],["profiles",{config:{profileWritesEnabled:true}}],["origin",{origin:"https://cienciasmilitares.org"}]])await t.test(name,async st=>{const x=await setup(st,opts);assert.equal(x.d.panel.hidden,true);assert.equal(x.input(),undefined);assert.equal(x.posts.length,0);assert.equal(x.handlers.length,1);});
});
test("observer mount failure does not break previous Central",async t=>{const x=await setup(t,{omitObserver:true});assert.equal(x.d.section.hidden,false);assert(x.d.panel.hidden);assert.equal(x.handlers.length,1);assert.equal(x.posts.length,0);});
test("close unsubscribes existing bridge and clears observer",async t=>{const x=await setup(t);await click(x);x.mounted.close();x.mounted.close();assert.equal(x.unsubscribed(),1);assert(x.d.section.hidden&&x.d.panel.hidden);assert.doesNotMatch(x.d.text(),/Observação verificada/);});
