"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),{Script}=require("node:vm");
const {wireRuntime}=require("./prepare-private.cjs");
test("exact runtime export is wrapped without changing its body",()=>{const old='"use strict";\nfunction createWorker(snapshot){return snapshot;}\nmodule.exports={createWorker};\n',next=wireRuntime(old);new Script(next);assert(next.startsWith(old.slice(0,old.indexOf("module.exports"))));assert.match(next,/runtime-isolated/);assert.match(next,/mountObserver\(createWorker\(snapshot\)/);});
test("missing or changed runtime export fails closed",()=>assert.throws(()=>wireRuntime("module.exports={different};"),/ANCHOR_CHANGED/));
test("duplicate export or already wired source fails closed",()=>{assert.throws(()=>wireRuntime("module.exports={createWorker};\nmodule.exports={createWorker};"),/ANCHOR_CHANGED/);assert.throws(()=>wireRuntime("const mountObserver=1;\nmodule.exports={createWorker};"),/ALREADY_WIRED/);});
