"use strict";
// Synthetic GitHub transport: independent local SQLite fixture, never network.
const {DatabaseSync}=require("node:sqlite");
const {createHash}=require("node:crypto");
const SHA=/^[a-f0-9]{40}$/,DIG=/^[a-f0-9]{64}$/;
const REPO="guigrigoli-design/lcm-eceme",ROOT="https://api.github.com/repos/"+REPO;
const fail=()=>{throw Error("FIXTURE_ROUTE_DENIED");};
const sha=x=>createHash("sha1").update(JSON.stringify(x)).digest("hex");
function createFixtureRemote({filename,baseSha,planDigest,path,content,fault}){
 if(typeof filename!=="string"||!SHA.test(baseSha)||!DIG.test(planDigest)||!["data_news.json","data_events.json"].includes(path)||typeof content!=="string")fail();
 const baseTree=sha(["base",baseSha]),tree=sha(["tree",baseTree,path,content]),commit=sha(["commit",tree,baseSha]),branch="content-review/"+planDigest;
 const db=new DatabaseSync(filename);
 db.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS fixture_effects(digest TEXT,stage TEXT,value TEXT, PRIMARY KEY(digest,stage));");
 const get=stage=>{const v=db.prepare("SELECT value FROM fixture_effects WHERE digest=? AND stage=?").get(planDigest,stage);return v?JSON.parse(v.value):null;};
 const put=(stage,value)=>{if(fault===stage+":before")throw Error("FIXTURE_FAILURE");db.prepare("INSERT INTO fixture_effects VALUES(?,?,?)").run(planDigest,stage,JSON.stringify(value));if(fault===stage+":after")throw Error("FIXTURE_UNCERTAIN");return value;};
 const reply=v=>new Response(JSON.stringify(v),{status:200});
 const keys=(v,k)=>v&&Object.keys(v).sort().join(",")===k.sort().join(",");
 async function request(url,opt){
  if(!url.startsWith(ROOT+"/")||opt.redirect!=="error"||opt.headers.Authorization!=="Bearer ghs_SYNTHETIC_TEST_ONLY")fail();
  const route=url.slice(ROOT.length),b=opt.body?JSON.parse(opt.body):null;
  if(opt.method==="GET"&&route==="/git/commits/"+baseSha)return reply({sha:baseSha,tree:{sha:baseTree}});
  if(opt.method!=="POST")fail();
  if(route==="/git/trees"&&keys(b,["base_tree","tree"])&&b.base_tree===baseTree&&b.tree?.length===1&&keys(b.tree[0],["path","mode","type","content"])&&b.tree[0].path===path&&b.tree[0].mode==="100644"&&b.tree[0].type==="blob"&&b.tree[0].content===content)return reply(put("tree",{sha:tree}));
  if(route==="/git/commits"&&get("tree")?.sha===tree&&b?.tree===tree&&b.parents?.length===1&&b.parents[0]===baseSha&&b.message==="LCM content review "+planDigest)return reply(put("commit",{sha:commit,tree:{sha:tree},parents:[{sha:baseSha}]}));
  if(route==="/git/refs"&&get("commit")?.sha===commit&&b?.ref==="refs/heads/"+branch&&b.sha===commit)return reply(put("ref",{ref:b.ref,object:{sha:commit,type:"commit"}}));
  if(route==="/pulls"&&get("ref")?.object.sha===commit&&b?.head===branch&&b.base==="main"&&b.draft===true&&b.maintainer_can_modify===false)return reply(put("pr",{number:1,draft:true,state:"open",head:{ref:branch,sha:commit,repo:{full_name:REPO}},base:{ref:"main",sha:baseSha,repo:{full_name:REPO}}}));
  fail();
 }
 return {request,close:()=>db.close()};
}
// Read-only observation; independent from effect execution, never retries or repairs.
function observeFixture(filename,planDigest){
 const db=new DatabaseSync(filename,{readOnly:true});
 try{return db.prepare("SELECT stage,value FROM fixture_effects WHERE digest=? ORDER BY rowid").all(planDigest).map(r=>({stage:r.stage,value:JSON.parse(r.value)}));}finally{db.close();}
}
module.exports={createFixtureRemote,observeFixture};
