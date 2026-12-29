"use strict";
// Pure composition patch; applied only after 03G.9C draft integration in a private candidate.
const assert=require("node:assert/strict");
const paths=["/api/admin/publication/prepare","/api/admin/publication/submit","/api/admin/publication/inspect","/api/admin/publication/review"];
const previous=["/api/admin/snapshot","/api/admin/prepare","/api/admin/admission/prepare","/api/admin/drafts/save","/api/admin/drafts/list","/api/admin/drafts/load","/api/admin/drafts/archive"];
const before=JSON.stringify(previous),after=JSON.stringify([...previous,...paths]);
const routes={publicationPrepare:["publication/prepare",["id","expectedVersion","expectedContentDigest"]],publicationSubmit:["publication/submit",["id","expectedVersion","expectedContentDigest","approvedDigest"]],publicationInspect:["publication/inspect",["proposalDigest"]],publicationReview:["publication/review",["proposalDigest","confirmedDigest","confirmedPlanDigest","confirmation","decision"]]};
function once(s,a,b){assert.equal(s.split(a).length,2,"PUBLICATION_COMPOSITION_ANCHOR_CHANGED");return s.replace(a,b);}
function server(s,p){
 if(["tools/dev-worker/runtime.cjs","tools/content-review/dev-access-http.cjs"].includes(p))return once(s,before,after);
 if(p==="tools/content-review/admin-http.cjs"){
  const entries=Object.entries(routes).map(([op,[route,keys]])=>JSON.stringify("/api/admin/"+route)+":"+JSON.stringify([op,keys])).join(",\n ");
  s=once(s,'"/api/admin/snapshot":["snapshot",[]],','"/api/admin/snapshot":["snapshot",[]],\n '+entries+',');
  return once(s,"DRAFT_WRITES_DISABLED:403,","DRAFT_WRITES_DISABLED:403,PUBLICATION_REVIEW_DISABLED:403,DRAFT_UNAVAILABLE:409,STALE_DRAFT:409,CANONICAL_READ_UNCONFIRMED:503,CANONICAL_RATE_LIMITED:503,CANONICAL_UPSTREAM_UNAVAILABLE:503,CANONICAL_REPOSITORY_MISMATCH:503,CANONICAL_BLOB_MISMATCH:503,CANONICAL_ASSET_MISMATCH:503,UNVERIFIED_HISTORY:409,REBASE_CONFLICT:409,MODULE_NOT_IN_PILOT:400,CORRUPT_DRAFT:409,REVIEW_NOT_CONFIRMED:403,INVALID_INSPECTION:409,INSPECTION_EXPIRED:409,PLAN_MISMATCH:409,PUBLICATION_STORE_UNCONFIRMED:503,CONFLICT:409,NOT_FOUND:404,STALE:409,INVALID:400,");
 }
 if(p==="tools/content-review/dev-draft-store.cjs"){
  // Internal read only. The publication pilot independently checks schema, rows,
  // assets, canonical baseline, content digest and both draft versions. The
  // normal browser draft load continues through the full editorial validator.
  s=once(s,' async function load({bearer,id}={}){',' async function readStored({bearer,id},a){');
  s=once(s,'  const a=await actor(bearer);if(!UUID.test(id||""))fail("INVALID_ENVELOPE");','  if(!UUID.test(id||""))fail("INVALID_ENVELOPE");');
  s=once(s,'  const v=await validate(bearer,a,envelope(r.path,r.content));if(v.content!==r.content||v.contentDigest!==r.contentDigest||v.path!==r.path)fail("DRAFT_STORE_UNCONFIRMED");\n  return {...flag,status:"found",...m,content:r.content};','  return {...flag,status:"found",...m,content:r.content};\n }\n async function load({bearer,id}={}){\n  const a=await actor(bearer),r=await readStored({bearer,id},a);if(r.status!=="found")return r;\n  const v=await validate(bearer,a,envelope(r.path,r.content));if(v.content!==r.content||v.contentDigest!==r.contentDigest||v.path!==r.path)fail("DRAFT_STORE_UNCONFIRMED");\n  return r;');
  s=once(s,' return Object.freeze({save,list,load,archive});',' async function loadForReview(input){\n  const a=await actor(input?.bearer),r=await readStored(input,a);if(r.status!=="found")return r;\n  if(!["data_news.json","data_events.json"].includes(r.path))fail("MODULE_NOT_IN_PILOT");\n  return r;\n }\n return Object.freeze({save,list,load,archive,loadForReview});');
  return s;
 }
 if(p==="tools/content-review/dev-admin-http.cjs"){
  s=once(s,before,after);
  s=once(s,'...(Object.hasOwn(config,"draftSecret")?["draftSecret"]:[])','...(Object.hasOwn(config,"draftSecret")?["draftSecret"]:[]),...(Object.hasOwn(config,"publicationFactory")?["publicationFactory"]:[])');
  // The normal Worker never supplies this dependency. Even a new environment variable cannot enable review.
  s=once(s,' const handler=createAdminHandler(', ' const publication=typeof config.publicationFactory==="function"?config.publicationFactory({verifySession,loadDraft:x=>{if(!store)fail("DRAFT_WRITES_DISABLED");return store.loadForReview(x);},historicalRevision:baseline.baseRevision,historicalDigest:baseline.snapshotDigest,readHistoricalSnapshot:async({revision,digest,path})=>{if(revision!==baseline.baseRevision||digest!==baseline.snapshotDigest||!["data_news.json","data_events.json"].includes(path))fail("UNVERIFIED_HISTORY");const s=baseline.read();const bucket=path==="data_news.json"?"news":"events";return {baseRevision:revision,snapshotDigest:digest,rows:s.data[bucket],assets:s.assets.news};}}):null;\n const handler=createAdminHandler(');
  const dispatch=`  if(op==="publicationPrepare"||op==="publicationSubmit"||op==="publicationInspect"||op==="publicationReview"){
   if(!publication)fail("PUBLICATION_REVIEW_DISABLED");
   if(op==="publicationPrepare"||op==="publicationSubmit"){
    if(!/^(?:[1-9]|1[0-9]|20)$/.test(input.expectedVersion))fail("INVALID_REQUEST");
    const request={id:input.id,expectedVersion:Number(input.expectedVersion),expectedContentDigest:input.expectedContentDigest};
    return op==="publicationPrepare"?publication.prepareProposal({bearer:input.bearer,request}):publication.submit({bearer:input.bearer,request,approvedDigest:input.approvedDigest});
   }
   if(op==="publicationInspect")return publication.inspect(input);
   let confirmation;try{confirmation=JSON.parse(input.confirmation);}catch{fail("INVALID_REQUEST");}
   return publication.review({...input,confirmation});
  }
`;
  return once(s,'  if(op==="prepare")return prepare("editorial",input);',dispatch+'  if(op==="prepare")return prepare("editorial",input);');
 }
 throw Error("UNKNOWN_SERVER_FILE");
}
function browser(s,p){
 if(p==="lcm-admin/dev-transport.js")return once(s,before,after);
 if(p==="lcm-admin/connected-client.js"){
  const entries=Object.entries(routes).map(([op,value])=>op+":"+JSON.stringify(value)).join(",");
  return once(s,'snapshot:["snapshot",[]],','snapshot:["snapshot",[]],'+entries+',');
 }
 if(p==="lcm-admin/dev-client.js"){
  const setup=`  const publication=Object.freeze({
   prepareProposal:({id,expectedVersion,expectedContentDigest})=>guarded(async check=>{if(!center)fail("LOAD_REQUIRED");const r=await httpClient.invoke("publicationPrepare",{id,expectedVersion:String(expectedVersion),expectedContentDigest});check();return r;}),
   submit:({id,expectedVersion,expectedContentDigest,approvedDigest})=>guarded(async check=>{if(!center)fail("LOAD_REQUIRED");const r=await httpClient.invoke("publicationSubmit",{id,expectedVersion:String(expectedVersion),expectedContentDigest,approvedDigest});check();return r;}),
   inspect:({proposalDigest})=>guarded(async check=>{if(!center)fail("LOAD_REQUIRED");const r=await httpClient.invoke("publicationInspect",{proposalDigest});check();return r;}),
   review:({proposalDigest,confirmedDigest,confirmedPlanDigest,confirmation,decision})=>guarded(async check=>{if(!center)fail("LOAD_REQUIRED");const r=await httpClient.invoke("publicationReview",{proposalDigest,confirmedDigest,confirmedPlanDigest,confirmation:JSON.stringify(confirmation),decision});check();return r;})
  });
`;
  return once(s,'  return Object.freeze({load,prepareEditorial,prepareAdmission,reset,drafts,current:',setup+'  return Object.freeze({load,prepareEditorial,prepareAdmission,reset,drafts,publication,current:');
 }
 if(p==="lcm-admin/admin-editor.js"){
  s=once(s,"uiEpoch=0,draftUI=null;","uiEpoch=0,draftUI=null,publicationUI=null,submissionUI=null;");
  s=once(s,"uiEpoch++;draftUI?.clear();","uiEpoch++;draftUI?.clear();publicationUI?.clear();submissionUI?.clear();");
  s=once(s,"draftUI=LCMDevDraftUI.mount({panel,controller,","draftUI=LCMDevDraftUI.mount({panel,controller,onSelectPublication:d=>submissionUI?.select(d),");
  return once(s,'$("connected-rehearse").hidden=true;','publicationUI=LCMDevPublicationReview.mount({panel:$("publication-panel"),client:controller.publication});\n   submissionUI=LCMDevPublicationSubmission.mount({panel:$("publication-submission-panel"),client:controller.publication,onSubmitted:id=>publicationUI.selectDigest(id)});\n   $("connected-rehearse").hidden=true;');
 }
 if(p==="lcm-admin/draft-ui.js"){
  s=once(s,"getEpoch,lock,onRestore})","getEpoch,lock,onRestore,onSelectPublication})");
  return once(s,"li.append(restore,archive);list.append(li);",`li.append(restore,archive);
    if(typeof onSelectPublication==="function"&&["data_news.json","data_events.json"].includes(d.path)&&!d.archived&&!d.stale){
     const select=document.createElement("button");select.type="button";select.className="secondary";select.textContent="Selecionar para revisão";select.addEventListener("click",()=>{if(can()&&!d.archived&&!d.stale)onSelectPublication(d);});li.append(select);
    }list.append(li);`);
 }
 if(p==="auth-dev.html"){
  s=once(s,'<script src="lcm-admin/draft-ui.js"></script>','<script src="lcm-admin/draft-ui.js"></script><script src="lcm-admin/publication-review-ui.js"></script><script src="lcm-admin/publication-submission-ui.js"></script>');
  return once(s,'<section class="review" aria-labelledby="observation-heading">','<div id="publication-submission-panel"></div><div id="publication-panel"></div><section class="review" aria-labelledby="observation-heading">');
 }
 throw Error("UNKNOWN_BROWSER_FILE");
}
const serverPaths=["tools/dev-worker/runtime.cjs","tools/content-review/dev-access-http.cjs","tools/content-review/admin-http.cjs","tools/content-review/dev-admin-http.cjs"],browserPaths=["lcm-admin/dev-transport.js","lcm-admin/connected-client.js","lcm-admin/dev-client.js","lcm-admin/admin-editor.js","lcm-admin/draft-ui.js","auth-dev.html"];
module.exports={server,browser,serverPaths,browserPaths,paths};
