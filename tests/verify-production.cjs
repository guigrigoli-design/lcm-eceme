const fs=require("node:fs"),crypto=require("node:crypto");
const normalize=s=>s.replace(/\r\n/g,"\n").trim();
const hash=s=>crypto.createHash("sha256").update(normalize(s)).digest("hex");
const expected=hash(fs.readFileSync("index.html","utf8"));
(async()=>{
 for(let i=0;i<24;i++){
  try{
   const r=await fetch("https://cienciasmilitares.org/?lcm_verify="+Date.now(),{cache:"no-store",signal:AbortSignal.timeout(12000)});
   const body=await r.text();
   if(r.ok&&hash(body)===expected){console.log("Production HTTP "+r.status+"; HTML SHA-256 matches the merged version: "+expected);return;}
   console.log("Production not yet matching candidate (HTTP "+r.status+")");
  }catch(e){console.log("Production check: "+e.message);}
  await new Promise(r=>setTimeout(r,5000));
 }
 throw Error("Production HTML did not match the merged version within the verification window");
})().catch(e=>{console.error(e.message);process.exitCode=1;});
