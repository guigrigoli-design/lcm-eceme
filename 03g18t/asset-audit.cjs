"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),{createHash}=require("node:crypto");
const sha=b=>createHash("sha256").update(b).digest("hex");
function inventory(root){
 const files=[],directories=[];
 function visit(rel=""){
  for(const e of fs.readdirSync(path.join(root,rel),{withFileTypes:true})){
   const p=rel?rel+"/"+e.name:e.name;
   if(e.isDirectory()){directories.push(p);visit(p);}
   else {assert(e.isFile()&&!e.isSymbolicLink(),"UNSAFE_ASSET_ENTRY");const b=fs.readFileSync(path.join(root,p));files.push([p,sha(b),b.length]);}
  }
 }
 visit();
 files.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);directories.sort();
 const digest=sha(JSON.stringify(files.map(([p,h])=>[p,h])));
 return {fileCount:files.length,directoryCount:directories.length,entryCount:files.length+directories.length,digest,directories,files};
}
function capture(root,out){
 const r=inventory(root);
 assert.equal(r.fileCount,108);assert.equal(r.digest,"7daba188987e47fff15fd021323d9bfbb655bdf956f7c834e019117da1cbeeb8");
 fs.writeFileSync(out,JSON.stringify(r,null,2)+"\n",{mode:0o600,flag:"wx"});
 console.log("LCM_18T_INVENTORY "+JSON.stringify({fileCount:r.fileCount,directoryCount:r.directoryCount,entryCount:r.entryCount,digest:r.digest,directories:r.directories,hidden:r.files.filter(([p])=>p.split("/").some(x=>x.startsWith("."))).map(([p])=>p)}));
}
function compare(before,after,log){
 const a=JSON.parse(fs.readFileSync(before)),b=JSON.parse(fs.readFileSync(after));assert.deepEqual(a,b,"ASSET_MUTATION");
 const reports=[...fs.readFileSync(log,"utf8").matchAll(/Read (\d+) files from the assets directory/g)].map(x=>Number(x[1]));
 console.log("LCM_18T_COMPARISON "+JSON.stringify({actualFiles:a.fileCount,directories:a.directoryCount,allEntries:a.entryCount,wranglerReported:reports,unchanged:true,exactFileMatch:reports.length===1&&reports[0]===a.fileCount,manifest:a.files.map(([p,h])=>[p,h])}));
}
module.exports={inventory};
if(require.main===module){const [mode,...args]=process.argv.slice(2);if(mode==="capture")capture(...args);else if(mode==="compare")compare(...args);else throw Error("UNRECOGNIZED_MODE");}
