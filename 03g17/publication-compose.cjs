"use strict";
// Pure composition patch; applied only after 03G.9C draft integration in a private candidate.
const assert=require("node:assert/strict");
const paths=["/api/admin/publication/inspect","/api/admin/publication/review"];
const previous=["/api/admin/snapshot","/api/admin/prepare","/api/admin/admission/prepare","/api/admin/drafts/save","/api/admin/drafts/list","/api/admin/drafts/load","/api/admin/drafts/archive"];
const before=JSON.stringify(previous),after=JSON.stringify([...previous,...paths]);
const routes={publicationInspect:["publication/inspect",["proposalDigest"]],publicationReview:["publication/review",["proposalDigest","confirmedDigest","confirmedPlanDigest","confirmation","decision"]]};
function once(s,a,b){assert.equal(s.split(a).length,2,"PUBLICATION_COMPOSITION_ANCHOR_CHANGED");return s.replace(a,b);}
function server(s,p){
 if(["tools/dev-worker/runtime.cjs","tools/content-review/dev-access-http.cjs"].includes(p))return once(s,before,after);
 if(p==="tools/content-review/admin-http.cjs"){
  const entries=Object.entries(routes).map(([op,[route,keys]])=>JSON.stringify("/api/admin/"+route)+":"+JSON.stringify([op,keys])).join(",\n ");
  s=once(s,'"/api/admin/snapshot":["snapshot",[]],','"/api/admin/snapshot":["snapshot",[]],\n '+entries+',');
  return once(s,"DRAFT_WRITES_DISABLED:403,","DRAFT_WRITES_DISABLED:403,PUBLICATION_REVIEW_DISABLED:403,REVIEW_NOT_CONFIRMED:403,INVALID_INSPECTION:409,INSPECTION_EXPIRED:409,PLAN_MISMATCH:409,PUBLICATION_STORE_UNCONFIRMED:503,CONFLICT:409,NOT_FOUND:404,STALE:409,INVALID:400,");
 }
 if(p==="tools/content-review/dev-admin-http.cjs"){
  s=once(s,before,after);
  s=once(s,'...(Object.hasOwn(config,"draftSecret")?["draftSecret"]:[])','...(Object.hasOwn(config,"draftSecret")?["draftSecret"]:[]),...(Object.hasOwn(config,"publicationFactory")?["publicationFactory"]:[])');
  // The normal Worker never supplies this dependency. Even a new environment variable cannot enable review.
  s=once(s,' const handler=createAdminHandler(', ' const publication=typeof config.publicationFactory==="function"?config.publicationFactory({verifySession}):null;\n const handler=createAdminHandler(');
  const dispatch=`  if(op==="publicationInspect"||op==="publicationReview"){
   if(!publication)fail("PUBLICATION_REVIEW_DISABLED");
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
   inspect:({proposalDigest})=>guarded(async check=>{if(!center)fail("LOAD_REQUIRED");const r=await httpClient.invoke("publicationInspect",{proposalDigest});check();return r;}),
   review:({proposalDigest,confirmedDigest,confirmedPlanDigest,confirmation,decision})=>guarded(async check=>{if(!center)fail("LOAD_REQUIRED");const r=await httpClient.invoke("publicationReview",{proposalDigest,confirmedDigest,confirmedPlanDigest,confirmation:JSON.stringify(confirmation),decision});check();return r;})
  });
`;
  return once(s,'  return Object.freeze({load,prepareEditorial,prepareAdmission,reset,drafts,current:',setup+'  return Object.freeze({load,prepareEditorial,prepareAdmission,reset,drafts,publication,current:');
 }
 if(p==="lcm-admin/admin-editor.js"){
  s=once(s,"uiEpoch=0,draftUI=null;","uiEpoch=0,draftUI=null,publicationUI=null;");
  s=once(s,"uiEpoch++;draftUI?.clear();","uiEpoch++;draftUI?.clear();publicationUI?.clear();");
  return once(s,'$("connected-rehearse").hidden=true;','publicationUI=LCMDevPublicationReview.mount({panel:$("publication-panel"),client:controller.publication});\n   $("connected-rehearse").hidden=true;');
 }
 if(p==="auth-dev.html"){
  s=once(s,'<script src="lcm-admin/draft-ui.js"></script>','<script src="lcm-admin/draft-ui.js"></script><script src="lcm-admin/publication-review-ui.js"></script>');
  return once(s,'<section class="review" aria-labelledby="observation-heading">','<div id="publication-panel"></div><section class="review" aria-labelledby="observation-heading">');
 }
 throw Error("UNKNOWN_BROWSER_FILE");
}
const serverPaths=["tools/dev-worker/runtime.cjs","tools/content-review/dev-access-http.cjs","tools/content-review/admin-http.cjs","tools/content-review/dev-admin-http.cjs"],browserPaths=["lcm-admin/dev-transport.js","lcm-admin/connected-client.js","lcm-admin/dev-client.js","lcm-admin/admin-editor.js","auth-dev.html"];
module.exports={server,browser,serverPaths,browserPaths,paths};
