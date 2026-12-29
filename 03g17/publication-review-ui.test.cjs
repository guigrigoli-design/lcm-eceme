"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {mount}=require("./publication-review-ui.js");
class Node{
 constructor(tag,doc){this.tagName=tag;this.ownerDocument=doc;this.children=[];this.value="";this.checked=false;this.textContent="";}
 append(n){this.children.push(n);n.parent=this;}
 replaceChildren(){this.children=[];}
 remove(){this.parent.children=this.parent.children.filter(n=>n!==this);}
 setAttribute(k,v){this[k]=v;}
 get innerHTML(){throw Error("Unsafe HTML");}set innerHTML(v){throw Error("Unsafe HTML");}
}
const id="a".repeat(64),plan="b".repeat(64),proof="c".repeat(64);
const view={digest:id,planDigest:plan,contentDigest:"d".repeat(64),baseSha:"e".repeat(40),path:"data_news.json",version:1,state:"submitted",own:false,canReview:true,publicationEnabled:false,writeEnabled:false,mergeEnabled:false,deployEnabled:false,confirmation:{issued:42,proof},changes:[{index:0,operation:"update",fields:[{field:"title",before:"Antes",after:"<img src=x onerror=alert(1)>"}]}],history:[{operation:"submitted",at:"2026-12-27T12:00:00Z",actorRole:"author"}]};
function fixture(v=view,override={}){
 const doc={createElement:t=>new Node(t,doc)},panel=new Node("div",doc),calls=[];
 const ui=mount({panel,client:{inspect:async()=>v,review:async x=>{calls.push(x);return {digest:id,state:x.decision==="approve"?"approved":"rejected",publicationEnabled:false,writeEnabled:false,mergeEnabled:false,deployEnabled:false};},...override}});
 const all=()=>{const walk=n=>[n,...n.children.flatMap(walk)];return walk(panel);}, find=(tag,text)=>all().find(n=>n.tagName===tag&&(text===undefined||n.textContent===text));
 const input=find("input"),check=all().filter(n=>n.tagName==="input")[1],load=find("button","Consultar proposta"),approve=find("button","Aprovar proposta"),reject=find("button","Rejeitar proposta"),status=all().find(n=>n.role==="status");
 async function consult(){input.value=id;input.oninput();await load.onclick();}
 return {ui,panel,calls,all,input,check,load,approve,reject,status,consult};
}
test("renders literal changed value, requires confirmation, never publishes",async()=>{const f=fixture();await f.consult();assert.ok(f.all().some(n=>n.textContent===view.changes[0].fields[0].after));assert.ok(f.approve.disabled);await f.approve.onclick();assert.equal(f.calls.length,0);f.check.checked=true;f.check.onchange();assert.equal(f.approve.disabled,false);await f.approve.onclick();assert.equal(f.calls[0].confirmedPlanDigest,plan);assert.match(f.status.textContent,/Nenhum conteúdo foi publicado/);assert.ok(f.approve.disabled);});
test("author cannot approve even with forged UI checked flag",async()=>{const f=fixture({...view,own:true,canReview:false,confirmation:null});await f.consult();f.check.checked=true;f.check.onchange();await f.approve.onclick();assert.equal(f.calls.length,0);assert.ok(f.approve.disabled);});
test("refuses impossible own-and-review response",async()=>{const f=fixture({...view,own:true});await f.consult();assert.match(f.status.textContent,/Não foi possível/);assert.ok(f.approve.disabled);});
test("clears stale inspection on ID change",async()=>{const f=fixture();await f.consult();f.check.checked=true;f.check.onchange();f.input.value="f".repeat(64);f.input.oninput();await f.approve.onclick();assert.equal(f.calls.length,0);});
test("late response after logout/clear discarded",async()=>{let resolve;const f=fixture(view,{inspect:()=>new Promise(r=>resolve=r)});const pending=f.consult();f.ui.clear();resolve(view);await pending;assert.ok(f.approve.disabled);assert.equal(f.status.textContent,"");});
test("uncertain decision demands new query rather than retry",async()=>{let n=0;const f=fixture(view,{review:async()=>{n++;throw Error("timeout");}});await f.consult();f.check.checked=true;f.check.onchange();await f.reject.onclick();await f.reject.onclick();assert.equal(n,1);assert.match(f.status.textContent,/Consulte novamente/);});
