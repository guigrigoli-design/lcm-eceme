"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),{before,after,required,placeholder}=require("../remote-guard.cjs");
const existing="22d8cc5e-0000-4000-8000-000000000000", candidate="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const s={activeToken:true,versions:[placeholder,existing],current:[{id:placeholder,percentage:100}],secretNames:[...required],secretCount:6,enabled:true,previews:false};
test("remote state guard admits solely the exact existing placeholder and secret inventory",()=>{
 assert(before(s));for(const patch of [{activeToken:false},{versions:[placeholder]},{versions:[placeholder,existing,candidate]},{current:[{id:existing,percentage:100}]},{current:[{id:placeholder,percentage:50}]},{secretCount:7},{secretNames:required.slice(1)},{enabled:false},{previews:true}])assert.throws(()=>before({...s,...patch}));
});
test("post-upload guard proves one new version while active traffic and six secrets remain unchanged",()=>{
 const next={...s,versions:[candidate,placeholder,existing]};assert.equal(after(next,s),candidate);for(const patch of [{current:[{id:candidate,percentage:100}]},{secretCount:5},{previews:true},{versions:[candidate,placeholder,existing,"unexpected"]}])assert.throws(()=>after({...next,...patch},s));
});
