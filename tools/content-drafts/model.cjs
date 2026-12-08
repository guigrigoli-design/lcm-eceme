(function(factory){
 "use strict";
 if(typeof module!=="undefined"&&module.exports)module.exports=factory(require("../../js/content-safety.js"));
 else globalThis.LCMDrafts=factory(LCMContent);
})(function(safety){
"use strict";
const {validate,localImage,link}=safety;
// Isolated draft model. No persistence, authentication, network or public asset.
const paths=Object.freeze({news:"data_news.json",events:"data_events.json"});
const copy=x=>JSON.parse(JSON.stringify(x));
const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function createDraft({bucket,baseSha,rows,assets}){
 if(!own(paths,bucket)||typeof baseSha!=="string"||!/^[0-9a-f]{40}$/.test(baseSha)||!Array.isArray(rows)||!Array.isArray(assets))throw Error("Invalid draft baseline");
 const original=copy(rows);
 if(!validate(bucket,original))throw Error("Invalid draft baseline");
 const media=new Set(assets.filter(x=>typeof x==="string"&&/^[a-z0-9_-]+\.png$/.test(x)));
 let current=copy(original);
 const checked=(row,previous)=>{
  if(!row||typeof row!=="object"||Array.isArray(row))throw Error("Invalid record");
  if(bucket==="news"&&(!previous||row.image!==previous.image)){
   const name=localImage(row.image);
   if(!name||!media.has(name.split("?")[0]))throw Error("Select an existing approved image");
  }
  if(bucket==="events"&&(!previous||row.material_link!==previous.material_link)&&!link(row.material_link))throw Error("Select a valid HTTPS material link");
 };
 function commit(next){if(!validate(bucket,next))throw Error("Invalid content");current=copy(next);}
 function update(index,row){
  if(!Number.isSafeInteger(index)||index<0||index>=current.length)throw Error("Unknown record");
  const previous=current[index],candidate=copy(row);
  if(!candidate||typeof candidate!=="object"||Array.isArray(candidate))throw Error("Invalid record");
  if(bucket==="events"&&candidate.id!==previous.id)throw Error("Event identifier cannot change");
  checked(candidate,previous);const next=copy(current);next[index]=candidate;commit(next);
 }
 function append(row){
  const candidate=copy(row);
  if(!candidate||typeof candidate!=="object"||Array.isArray(candidate))throw Error("Invalid record");
  if(bucket==="events"){
   if(own(candidate,"id"))throw Error("Event ID is allocated by the draft");
   candidate.id=current.reduce((max,x)=>Math.max(max,x.id),0)+1;
  }
  checked(candidate,null);commit([...current,candidate]);
 }
 function exportChange(){
  if(same(original,current))throw Error("No changes");
  return Object.freeze({path:paths[bucket],baseSha,content:JSON.stringify(current,null,2)+"\n"});
 }
 return Object.freeze({list:()=>copy(current),update,append,reset:()=>{current=copy(original);},exportChange});
}
return Object.freeze({createDraft});
});
