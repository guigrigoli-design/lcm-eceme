"use strict";
// Test fixture generator; never writes public files or creates institutional drafts.
const fs=require("node:fs"),path=require("node:path");
const m=require("../03g18m/pilot-baseline.json"),{sha256}=require("../03g18m/rebase-pilot.cjs");
function syntheticRequest(file){
 if(!m.allowlist.includes(file))throw Error("FIXTURE_MODULE_NOT_ALLOWED");
 const rows=JSON.parse(fs.readFileSync(path.resolve(__dirname,"..",file),"utf8"));
 rows[0].desc.pt+=" [ensaio local 03G.18N — não publicar]";
 const content=JSON.stringify(rows);
 return {mode:"synthetic-rebase",acknowledgement:"REBASE_NO_RELEASE_AUTHORIZATION",observedCanonicalHead:m.canonicalRevision,historicalRevision:m.historicalRevision,administrativeSourceRevision:m.administrativeSourceRevision,path:file,version:1,content,contentDigest:sha256(content)};
}
if(require.main===module){
 (async()=>{const [dir,file,stage,fault]=process.argv.slice(2);let o;try{o=await require("./persistent-pilot.cjs").open(dir,syntheticRequest(file));console.log(JSON.stringify(o.run(stage,fault?{fault}:{})));}finally{o?.close();}})().catch(e=>{console.error(e.message);process.exitCode=2;});
}
module.exports={syntheticRequest};
