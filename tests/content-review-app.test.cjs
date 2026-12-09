"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{generateKeyPairSync,verify}=require("node:crypto");
const {createInstallationIssuer,validToken}=require("../tools/content-review/github-app.cjs");
const {createGithubWriter}=require("../tools/content-review/writer.cjs");
const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048,privateKeyEncoding:{type:"pkcs8",format:"pem"},publicKeyEncoding:{type:"spki",format:"pem"}});
const now=Date.parse("2026-12-08T12:00:00Z"),perms={contents:"write",pull_requests:"write",metadata:"read"};
const good={token:"ghs_TEST_SYNTHETIC",expires_at:new Date(now+3600000).toISOString(),permissions:perms,repositories:[{id:1137151282,full_name:"guigrigoli-design/lcm-eceme"}]};
function fixture(overrides={},status=201){
 const calls=[],issuer=createInstallationIssuer({clientId:"Iv1_SYNTHETIC",installationId:123,privateKey,clock:()=>now,request:async(url,opt)=>{
 calls.push({url,opt});return new Response(JSON.stringify({...good,...overrides}),{status});
 }});return {issuer,calls};
}
test("JWT is RS256-signed, short-lived and scoped to one repo",async()=>{
 const f=fixture(),out=await f.issuer.mint(),{url,opt}=f.calls[0],jwt=opt.headers.Authorization.slice(7),[h,p,s]=jwt.split(".");
 assert.equal(url,"https://api.github.com/app/installations/123/access_tokens");assert.equal(opt.method,"POST");assert.equal(opt.redirect,"error");
 assert.deepEqual(JSON.parse(Buffer.from(h,"base64url")),{alg:"RS256",typ:"JWT"});
 assert.deepEqual(JSON.parse(Buffer.from(p,"base64url")),{iat:now/1000-60,exp:now/1000+480,iss:"Iv1_SYNTHETIC"});
 assert.ok(verify("RSA-SHA256",Buffer.from(h+"."+p),publicKey,Buffer.from(s,"base64url")));
 assert.deepEqual(JSON.parse(opt.body),{repository_ids:[1137151282],permissions:perms});
 assert.equal(out.expiresAt,now+3600000);assert.equal(out.token,good.token);
});
test("rejects scope, permission, expiry or malformed token deviations",async()=>{
 for(const x of [{repositories:[]},{repositories:[...good.repositories,{id:1}]},{repositories:[{id:1,full_name:good.repositories[0].full_name}]},{permissions:{...perms,administration:"write"}},{permissions:{...perms,contents:"read"}},{expires_at:new Date(now+1000).toISOString()},{expires_at:new Date(now+7200000).toISOString()},{token:"ghp_wrong"},{token:"ghs_bad\r\nheader"}])await assert.rejects(fixture(x).issuer.mint(),{message:"GITHUB_INSTALLATION_TOKEN_UNCONFIRMED"});
 await assert.rejects(fixture({},403).issuer.mint(),{message:"GITHUB_INSTALLATION_TOKEN_UNCONFIRMED"});
});
test("supports both token formats and no implicit transport",async()=>{
 for(const token of ["ghs_LEGACY","ghs_123_aaa.bbb.ccc"]){assert.equal(validToken(token),true);assert.equal((await fixture({token}).issuer.mint()).token,token);assert.doesNotThrow(()=>createGithubWriter({request:()=>{},installationToken:token}));}
 assert.throws(()=>createInstallationIssuer({clientId:"Iv1_SYNTHETIC",installationId:123,privateKey}));
 assert.throws(()=>createInstallationIssuer({clientId:"Iv1_SYNTHETIC",installationId:123,privateKey:"not-a-key",request:()=>{}}));
});
test("upstream exception cannot leak credential material",async()=>{
 const i=createInstallationIssuer({clientId:"Iv1_SYNTHETIC",installationId:123,privateKey,request:async()=>{throw Error("synthetic secret");},clock:()=>now});
 await assert.rejects(i.mint(),{message:"GITHUB_INSTALLATION_TOKEN_UNCONFIRMED"});
});
