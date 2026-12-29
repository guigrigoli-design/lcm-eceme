"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),{runtimeFactory,ENABLE}=require("./publication-runtime.cjs"),{wire}=require("./compose-publication-dev.cjs");
const base={mode:ENABLE,secret:"a".repeat(64),draftSecret:"b".repeat(64),readToken:"github_pat_"+"S".repeat(82),authOrigin:"https://myfgimscxvczmkhxunij.supabase.co",publishableKey:"sb_publishable_SYNTHETIC_TEST_ONLY_000",request:()=>{throw Error("NETWORK_NOT_ALLOWED");},now:()=>1000};
test("off, absent and malformed modes and credentials fail closed without network",()=>{
 for(const changes of [{mode:undefined},{mode:"disabled"},{mode:"true"},{secret:undefined},{secret:"x"},{secret:base.draftSecret},{draftSecret:undefined},{readToken:undefined},{readToken:"ghp_"+ "x".repeat(36)},{readToken:"github_pat_\n"+"x".repeat(80)},{authOrigin:"https://fskzxgkvblyltxkkjmqs.supabase.co"},{publishableKey:"service_role"},{request:undefined}])assert.equal(runtimeFactory({...base,...changes}),undefined);
 assert.equal(typeof runtimeFactory(base),"function");
});
test("factory binds only canonical DEV configuration; no network before authorized invocation",async()=>{
 const factory=runtimeFactory(base);
 const api=factory({verifySession:async()=>null,loadDraft:async()=>{throw Error("DRAFT_NOT_ALLOWED");},historicalRevision:"b".repeat(40),historicalDigest:"c".repeat(64),readHistoricalSnapshot:async()=>{throw Error("SNAPSHOT_NOT_ALLOWED");}});
 assert.deepEqual(Object.keys(api).sort(),["inspect","prepareProposal","review","submit"].sort());
 await assert.rejects(api.inspect({bearer:"invalid",proposalDigest:"a".repeat(64)}),/FORBIDDEN/);
});
test("patch refuses changed trusted anchors",()=>assert.throws(()=>wire("invalid"),/WORKER_BINDING_ANCHOR_CHANGED/));
test("worker wiring uses secret binding only at runtime; no credential value in code or main service config",()=>{
 const s=wire('const {createDevAccessHttp}=require("../content-review/dev-access-http.cjs");\nconst cfg=[env.LCM_DEV_DRAFT_HMAC_SECRET];\nconst handler=createDevAccessHttp({draftSecret:cfg[5]},access:0);');
 assert(s.includes('env.LCM_DEV_CANONICAL_GITHUB_READ_TOKEN'));
 assert(s.includes('readToken:cfg[8]'));
 assert(s.includes('draftSecret:cfg[5],...(publicationFactory?{publicationFactory}:{})'));
 assert(!s.includes(base.readToken));
});
