"use strict";
// Node-only build, never upload this stage. No credential inputs or network.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),{createHash}=require("node:crypto"),assert=require("node:assert/strict");
const pins=require("./source-pins.json");
function checked(root,relative,expected){
 const real=fs.realpathSync(root);let p=real;
 for(const part of relative.split("/")){
  assert(part&&part!=="."&&part!=="..","UNSAFE_SOURCE_PATH");
  p=path.join(p,part);assert(!fs.lstatSync(p).isSymbolicLink(),"SYMLINK_SOURCE_DENIED");
 }
 assert(fs.statSync(p).isFile(),"NOT_SOURCE_FILE");
 const b=fs.readFileSync(p);
 assert.equal(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex"),expected,"SOURCE_BLOB_MISMATCH: "+relative);
 return b;
}
function prepare({publicRoot,runtimeRoot}){
 // Verify all sources before any copy; private stage contains no credentials.
 const files=pins.map(x=>[x.destination,checked(x.source==="private-runtime"?runtimeRoot:publicRoot,x.path,x.blob)]);
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-18p-private-"));fs.chmodSync(root,0o700);
 const write=(p,b)=>{const f=path.join(root,p);fs.mkdirSync(path.dirname(f),{recursive:true,mode:0o700});fs.writeFileSync(f,b,{flag:"wx",mode:0o600});};
 try{
  for(const [p,b] of files)write(p,b);
  for(const p of ["observer-composed.cjs","observer-composed.test.cjs"])write("03g18p/"+p,fs.readFileSync(path.join(__dirname,p)));
  return root;
 }catch(e){fs.rmSync(root,{recursive:true,force:true});throw e;}
}
module.exports={prepare,checked};
if(require.main===module){assert(process.argv.length===4&&process.env.LCM_18P_BUILD==="explicit-private-local-only","EXPLICIT_LOCAL_BUILD_REQUIRED");console.log(prepare({publicRoot:process.argv[2],runtimeRoot:process.argv[3]}));}
