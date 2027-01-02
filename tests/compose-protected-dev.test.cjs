"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),os=require("node:os"),{createHash}=require("node:crypto");
const compose=require("../scripts/compose-protected-dev.cjs"),plan=require("../docs/03g9a-operational-dev.json"),pinned=require("../scripts/protected-dev-runtime.json");
const hash=b=>createHash("sha256").update(b).digest("hex");
test("new actual Auth controller retains profile guard and mounts administrative editor only on exact DEV",()=>{
 const original=fs.readFileSync(path.join(__dirname,"../js/auth-dev-page.js"),"utf8"),out=compose.composeController(original);
 assert(out.includes("if(LCM_DEV_AUTH.environment==='development'&&LCM_DEV_AUTH.url==='https://myfgimscxvczmkhxunij.supabase.co'&&LCM_DEV_AUTH.invitesEnabled===false&&location.origin==='https://lcm-eceme-dev.guigrigoli.workers.dev')"));
 assert(out.includes("adminMount?.synchronize();"));assert(out.includes("if(!profilesReadOnly)li.append(button)"));assert(out.includes("if(profilesReadOnly||!isAdmin()||epoch!==profilesEpoch)return;"));
 assert.throws(()=>compose.composeController(original.replace("let inviteEpoch=0,profilesEpoch=0;","let inviteEpoch=0;")),/CONTROLLER_ANCHOR_CHANGED/);
});
test("Worker target cannot mutate PROD or replace runtime with static-only hosting",()=>{
 const good={name:plan.target.worker,main:"worker-dev.mjs",workers_dev:true,preview_urls:false,assets:{directory:"./dist-auth-preview",binding:"ASSETS",run_worker_first:["/api","/api/*"]}};
 assert.deepEqual(compose.verifyConfig(JSON.stringify(good)),good);
 for(const bad of [{...good,name:"lcm-eceme-prod"},{...good,preview_urls:true},{...good,main:null},{...good,route:"cienciasmilitares.org/*"},{...good,assets:{...good.assets,run_worker_first:[]}}])assert.throws(()=>compose.verifyConfig(JSON.stringify(bad)));
 assert.equal(Object.keys(pinned).length,20);assert(Object.values(pinned).every(x=>/^[a-f0-9]{40}$/.test(x)));
});
test("private overlay accepts only reviewed asset inventory, digest and DEV baseline; changes fail closed",()=>{
 const stage=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-synthetic-protected-overlay-"));
 try{
  const digest="a".repeat(64),input={kind:"lcm-dev-build-input-v1",sourceRevision:"52ec60d855f08564db9512d34c5edcb61cff3d1c",baseRevision:plan.source.base,snapshotDigest:digest,overlay:{}};
  for(const f of compose.files){
   const b=Buffer.from(f==="lcm-admin/dev-baseline.js"?'globalThis.LCMDevBaseline=Object.freeze({digest:"'+digest+'"});\n':f==="auth-dev.html"?"Central Administrativa — DEV dev-client.js":"SYNTHETIC "+f);
   const p=path.join(stage,"private-overlay",f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,b);input.overlay[f]=hash(b);
  }
  const p=path.join(stage,"dev-build-input.json");fs.writeFileSync(p,JSON.stringify(input));
  assert.equal(compose.verifyOverlay(stage).entries.size,compose.files.length);
  fs.writeFileSync(path.join(stage,"private-overlay/lcm-admin/secret.txt"),"synthetic");
  assert.throws(()=>compose.verifyOverlay(stage),/OVERLAY_INVENTORY_MISMATCH/);
  fs.rmSync(path.join(stage,"private-overlay/lcm-admin/secret.txt"));
  fs.appendFileSync(path.join(stage,"private-overlay/lcm-admin/dev-client.js"),"tampered");
  assert.throws(()=>compose.verifyOverlay(stage),/OVERLAY_DIGEST_MISMATCH/);
 }finally{fs.rmSync(stage,{recursive:true,force:true});}
});
