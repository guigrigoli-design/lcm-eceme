"use strict";
// DOM-contract tests, not a real browser. The fetch boundary calls the actual
// protected HTTP fixture, and all upstream transport remains synthetic.
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const {fixture,bearer,access,ORIGIN,ROUTE,D}=require("./fixture.cjs");
function dom(){
 const doc={createElement(tag){return {tag,children:[],textContent:"",value:"",disabled:false,attrs:{},ownerDocument:doc,append(n){this.children.push(n);},replaceChildren(){this.children=[];},setAttribute(k,v){this.attrs[k]=v;}};}};
 const panel=doc.createElement("main");
 function walk(n){return [n,...n.children.flatMap(walk)];}
 return {panel,find:tag=>walk(panel).find(n=>n.tag===tag),text:()=>walk(panel).map(n=>n.textContent).join(" ")};
}
async function setup(){
 const f=await fixture(),d=dom(),requests=[];let denied=false,delay=null;
 const context={location:{origin:ORIGIN},fetch:async(url,o)=>{requests.push({url,o});assert.equal(url,ROUTE);assert.equal(o.method,"POST");assert.equal(o.redirect,"error");assert.equal(o.credentials,"same-origin");assert.equal(o.cache,"no-store");if(delay)await delay;return f.worker.fetch(new Request(ORIGIN+url,{method:"POST",headers:{...o.headers,Origin:ORIGIN,"Cf-Access-Jwt-Assertion":denied?"":access()},body:o.body}),f.env);}};
 vm.runInNewContext(fs.readFileSync(__dirname+"/observer-browser.js","utf8"),context);
 const api=context.LCMDevObserverBrowser.mount({panel:d.panel,sessionProvider:{getToken:async()=>bearer()}});
 return {f,d,api,requests,input:d.find("input"),button:d.find("button"),deny:()=>denied=true,delay:p=>delay=p};
}
test("client performs only read-only request and shows archive state",async()=>{const x=await setup();assert(x.button.disabled);x.input.value="bad";x.input.oninput();assert(x.button.disabled);x.input.value=D;x.input.oninput();assert(!x.button.disabled);await x.button.onclick();assert.match(x.d.text(),/Observação verificada/);assert.match(x.d.text(),/Rascunho não ativo/);assert.match(x.d.text(),/Publicação bloqueada/);assert.deepEqual(JSON.parse(x.requests[0].o.body),{proposalDigest:D});assert.equal(x.requests.length,1);x.api.invalidate();assert.equal(x.input.value,"");assert(x.button.disabled);assert.doesNotMatch(x.d.text(),/Publicação bloqueada/);});
test("client clears old result on Access denial",async()=>{const x=await setup();x.input.value=D;x.input.oninput();await x.button.onclick();x.deny();await x.button.onclick();assert.match(x.d.text(),/Não foi possível confirmar/);assert.doesNotMatch(x.d.text(),/Publicação bloqueada/);assert.equal(x.requests.length,2);});
test("client never renders a late response after session invalidation",async()=>{const x=await setup();let release;const p=new Promise(r=>release=r);x.delay(p);x.input.value=D;x.input.oninput();const pending=x.button.onclick();await new Promise(r=>setImmediate(r));x.api.invalidate();release();await pending;assert.doesNotMatch(x.d.text(),/Observação verificada/);assert(x.button.disabled);assert.equal(x.input.value,"");});
test("client cannot mount outside DEV origin",()=>{const d=dom(),context={location:{origin:"https://cienciasmilitares.org"}};vm.runInNewContext(fs.readFileSync(__dirname+"/observer-browser.js","utf8"),context);assert.throws(()=>context.LCMDevObserverBrowser.mount({panel:d.panel,sessionProvider:{getToken:async()=>bearer()}}),/DEV_OBSERVER_BROWSER_REQUIRED/);});
