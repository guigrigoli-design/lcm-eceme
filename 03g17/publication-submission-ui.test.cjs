"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{mount}=require("./publication-submission-ui.js");
class Node{constructor(tag,doc){this.tag=tag;this.ownerDocument=doc;this.children=[];this.textContent="";this.checked=false;}append(n){this.children.push(n);}replaceChildren(){this.children=[];}setAttribute(k,v){this[k]=v;}set innerHTML(v){throw Error("unsafe");}}
const draft={id:"33333333-3333-4333-8333-333333333333",path:"data_news.json",version:1,contentDigest:"a".repeat(64),archived:false,stale:false};
const flags={publicationEnabled:false,writeEnabled:false,mergeEnabled:false,deployEnabled:false,requiresHumanReview:true};
const p={draftId:draft.id,path:draft.path,version:1,contentDigest:draft.contentDigest,proposalDigest:"b".repeat(64),reviewPlanDigest:"c".repeat(64),canonicalRevision:"d".repeat(40),changes:[{index:0,operation:"update",fields:["title"]}],...flags};
function fixture(over={}){
 const doc={createElement:t=>new Node(t,doc)},panel=new Node("div",doc),calls=[],handoff=[];
 const ui=mount({panel,client:{prepareProposal:async q=>{calls.push(["prepare",q]);return p;},submit:async q=>{calls.push(["submit",q]);return {digest:p.proposalDigest,state:"submitted",...flags};},...over},onSubmitted:id=>handoff.push(id)});
 const all=()=>{const w=n=>[n,...n.children.flatMap(w)];return w(panel);},get=t=>all().find(n=>n.textContent===t);
 return {ui,calls,handoff,prepare:get("Preparar proposta"),submit:get("Submeter para revisão"),ack:all().find(n=>n.tag==="input"),status:all().find(n=>n.role==="status")};
}
test("select, prepare, explicitly confirm, submit and hand off exact digest",async()=>{const f=fixture();f.ui.select(draft);await f.prepare.onclick();assert.equal(f.submit.disabled,true);await f.submit.onclick();assert.equal(f.calls.length,1);f.ack.checked=true;f.ack.onchange();await f.submit.onclick();assert.equal(f.calls[1][1].approvedDigest,p.proposalDigest);assert.deepEqual(f.handoff,[p.proposalDigest]);assert.match(f.status.textContent,/Nenhuma publicação/);});
test("nonpilot and archived selection disabled",()=>{const f=fixture();f.ui.select({...draft,path:"data_intro.json"});assert.equal(f.prepare.disabled,true);f.ui.select({...draft,archived:true});assert.equal(f.prepare.disabled,true);});
test("late preparation after session clear discarded",async()=>{let done;const f=fixture({prepareProposal:()=>new Promise(r=>done=r)});f.ui.select(draft);const pending=f.prepare.onclick();f.ui.clear();done(p);await pending;assert.equal(f.submit.disabled,true);assert.equal(f.status.textContent,"");});
test("uncertain submission clears controls; digest available for inspection, no automatic retry",async()=>{let n=0;const f=fixture({submit:async()=>{n++;throw Error("timeout");}});f.ui.select(draft);await f.prepare.onclick();f.ack.checked=true;f.ack.onchange();await f.submit.onclick();await f.submit.onclick();assert.equal(n,1);assert.deepEqual(f.handoff,[p.proposalDigest]);assert.match(f.status.textContent,/Consulte a proposta/);});

test("diagnostic distinguishes canonical read failure without exposing raw exception",async()=>{for(const [err,expected] of [[Object.assign(Error("private"),{code:"CANONICAL_READ_UNCONFIRMED"}),/base canônica/],[Error("private token"),/Preparação não confirmada/]]){const f=fixture({prepareProposal:async()=>{throw err;}});f.ui.select(draft);await f.prepare.onclick();assert.match(f.status.textContent,expected);assert.doesNotMatch(f.status.textContent,/private/);assert.equal(f.submit.disabled,true);}});
