"use strict";
// 03G.17A: read-only diagnostic. No network, secrets, write adapter, merge or deployment.
const assert=require("node:assert/strict");
const {execFileSync}=require("node:child_process");
const manifest=Object.freeze({
  "repository": "guigrigoli-design/lcm-eceme",
  "canonicalRevision": "bff46ab11c3d136a2aaf4b49c339ffc7ca9f1015",
  "adminSourceRevision": "49557aac3534b23d14f2f552bec2f67c8ac8eaf2",
  "adminEmbeddedBaseRevision": "1d04d278528f770bf098d28b4e778600e14f3c6b",
  "files": {
    "data_coordinators.json": "9e04d0f14a5d5588c6cfe8775063a24d4df86eb5",
    "data_domains.json": "b19817a4c65c4ea8fb3490ca24764c6560458a51",
    "data_emeriti.json": "f893fb00c0bc3e973f2d0c6ade7a76fd09447551",
    "data_events.json": "94554661d28955df71544d034280fcb503fa7593",
    "data_ic.json": "43acb8a9a12255a24aaa32ae7f98b044e9e373b4",
    "data_intro.json": "1bd1ed7b0a8572f80a4b4aecb50905a3b903cc22",
    "data_news.json": "232d8dcf9978b2290093e2a97a3af857eb9e6fd3",
    "data_publications.json": "6125fe2fe2e16b63b16cd2db698960af0cc524ee",
    "data_researchers.json": "811ca60d94990cb6dd118d6c1b6b8ced5b73766c",
    "data_theses.json": "2374de46d3ed83d7e0e7b441b5551975c46bc0b6",
    "scripts/public-assets.json": "658c55a07aac0876aecb549aa5acf158366324d2"
  },
  "modules": {
    "Apresentação": "data_intro.json",
    "Notícias": "data_news.json",
    "Eventos": "data_events.json",
    "Domínios": "data_domains.json",
    "Pesquisadores": "data_researchers.json",
    "Coordenadores": "data_coordinators.json",
    "Eméritos": "data_emeriti.json",
    "Publicações": "data_publications.json",
    "Teses": "data_theses.json",
    "IC — coordenadores": "data_ic.json",
    "IC — documentos": "data_ic.json",
    "IC — alunos": "data_ic.json"
  },
  "pilotOnly": [
    "data_news.json",
    "data_events.json"
  ]
});
const must=(condition,code)=>{if(!condition)throw Error(code);};
function evaluate({head,canonical,source,publications}){
 must(head===manifest.canonicalRevision,"CANONICAL_HEAD_DRIFT");
 const paths=Object.keys(manifest.files);
 must(Object.keys(canonical).length===paths.length&&Object.keys(source).length===paths.length,"FILE_SET_MISMATCH");
 for(const path of paths){
  must(canonical[path]===manifest.files[path],"CANONICAL_BLOB_DRIFT:"+path);
  must(source[path]===manifest.files[path],"ADMIN_SOURCE_BLOB_DRIFT:"+path);
 }
 must(Array.isArray(publications)&&publications.length===65,"PUBLICATION_COUNT_MISMATCH");
 const counts={1:0,2:0,3:0};
 for(const row of publications){
  must(row&&typeof row==="object"&&!Object.hasOwn(row,"subarea_id")&&Number.isInteger(row.domain_id)&&Object.hasOwn(counts,row.domain_id),"INVALID_CLASSIFICATION");
  counts[row.domain_id]++;
 }
 must(counts[1]===24&&counts[2]===19&&counts[3]===22,"DOMAIN_COUNT_MISMATCH");
 return Object.freeze({status:"CONTENT_EQUIVALENT_PUBLICATION_BLOCKED",canonicalRevision:head,adminSourceRevision:manifest.adminSourceRevision,embeddedBaseRevision:manifest.adminEmbeddedBaseRevision,embeddedBaseStale:manifest.adminEmbeddedBaseRevision!==head,verifiedFiles:paths.length,modules:Object.keys(manifest.modules).length,domainCounts:counts,pilotPaths:manifest.pilotOnly,publicationEnabled:false,mergeEnabled:false,deployEnabled:false,requiresRebaseAndHumanReview:true});
}
function inspect(){
 const read=(...args)=>execFileSync("git",args,{encoding:"utf8",maxBuffer:1024*1024}).trim();
 const head=read("rev-parse","refs/remotes/origin/main");
 const collect=ref=>Object.fromEntries(Object.keys(manifest.files).map(p=>[p,read("rev-parse",ref+":"+p)]));
 return evaluate({head,canonical:collect(manifest.canonicalRevision),source:collect(manifest.adminSourceRevision),publications:JSON.parse(read("show",manifest.canonicalRevision+":data_publications.json"))});
}
function selfTest(){
 const input=()=>({head:manifest.canonicalRevision,canonical:{...manifest.files},source:{...manifest.files},publications:[...Array.from({length:24},()=>({domain_id:1})),...Array.from({length:19},()=>({domain_id:2})),...Array.from({length:22},()=>({domain_id:3}))]});
 const good=evaluate(input());assert.equal(good.verifiedFiles,11);assert.equal(good.modules,12);assert.equal(good.embeddedBaseStale,true);assert.equal(good.publicationEnabled,false);assert.equal(good.mergeEnabled,false);assert.equal(good.deployEnabled,false);assert.deepEqual(good.pilotPaths,["data_news.json","data_events.json"]);
 const cases=[
 ["head moved",x=>x.head="0".repeat(40),/CANONICAL_HEAD_DRIFT/],
 ["canonical changed",x=>x.canonical["data_news.json"]="0".repeat(40),/CANONICAL_BLOB_DRIFT/],
 ["source changed",x=>x.source["data_events.json"]="0".repeat(40),/ADMIN_SOURCE_BLOB_DRIFT/],
 ["missing file",x=>delete x.source["data_ic.json"],/FILE_SET_MISMATCH/],
 ["additional file",x=>x.canonical["unexpected.json"]="0".repeat(40),/FILE_SET_MISMATCH/],
 ["lost publication",x=>x.publications.pop(),/PUBLICATION_COUNT_MISMATCH/],
 ["legacy classification",x=>x.publications[0].subarea_id=1,/INVALID_CLASSIFICATION/],
 ["invalid domain",x=>x.publications[0].domain_id=4,/INVALID_CLASSIFICATION/],
 ["incorrect domain totals",x=>x.publications[0].domain_id=2,/DOMAIN_COUNT_MISMATCH/],
 ["string classification",x=>x.publications[0].domain_id="1",/INVALID_CLASSIFICATION/]];
 for(const [name,mutate,expected] of cases){const x=input();mutate(x);assert.throws(()=>evaluate(x),expected,name);}
 return {status:"PASS",positive:1,negative:cases.length};
}
module.exports={evaluate,inspect,selfTest};
if(require.main===module){
 if(process.argv.length!==3||!["--self-test","--inspect"].includes(process.argv[2]))throw Error("EXPLICIT_READ_ONLY_MODE_REQUIRED");
 console.log(JSON.stringify(process.argv[2]==="--self-test"?selfTest():inspect(),null,2));
}
