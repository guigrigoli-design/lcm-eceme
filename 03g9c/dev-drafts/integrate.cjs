"use strict";
// Apply only to the hash-verified private DEV composition, after the RC4 integrity assertions.
// No credential, snapshot, GitHub write, SQL or deployment side effects.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const routes={draftSave:["drafts/save",["id","expectedVersion","raw"]],draftList:["drafts/list",[]],draftLoad:["drafts/load",["id"]],draftArchive:["drafts/archive",["id","expectedVersion","expectedArchived","archived"]]};
const api=Object.values(routes).map(x=>"/api/admin/"+x[0]);
const pathAnchor='["/api/admin/snapshot","/api/admin/prepare","/api/admin/admission/prepare"]';
const expandedPaths=JSON.stringify([...JSON.parse(pathAnchor),...api]);
function once(s,a,b){assert.equal(s.split(a).length,2,"DEV_DRAFT_ANCHOR_CHANGED");return s.replace(a,b);}
function server(s,p){
 if(p==="tools/dev-worker/runtime.cjs"){
  s=once(s,pathAnchor,expandedPaths);
  s=once(s,"env.LCM_ACCESS_ALLOWED_EMAIL];","env.LCM_ACCESS_ALLOWED_EMAIL,env.LCM_DEV_DRAFT_HMAC_SECRET];");
  return once(s,"expectedDigest:cfg[1]},access:","expectedDigest:cfg[1],draftSecret:cfg[5]},access:");
 }
 if(p==="tools/content-review/dev-access-http.cjs")return once(s,pathAnchor,expandedPaths);
 if(p==="tools/content-review/admin-http.cjs"){
  const routeEntries=Object.entries(routes).map(([op,[route,keys]])=>JSON.stringify("/api/admin/"+route)+":"+JSON.stringify([op,keys])).join(",\n ");
  s=once(s,'"/api/admin/snapshot":["snapshot",[]],','"/api/admin/snapshot":["snapshot",[]],\n '+routeEntries+',');
  return once(s,"DRAFT_WRITES_DISABLED:403,","DRAFT_WRITES_DISABLED:403,DRAFT_STORE_UNCONFIRMED:503,INVALID_DRAFT_RESPONSE:503,INVALID_PROPOSAL:400,");
 }
 if(p==="tools/content-review/dev-admin-http.cjs"){
  s=once(s,pathAnchor,expandedPaths);
  s=once(s,'const {createHash}=require("node:crypto"),','const {createDraftStore}=require("./dev-draft-store.cjs");\nconst {createHash}=require("node:crypto"),');
  s=once(s,'["mode","origin","authOrigin","publishableKey","request","now","snapshotRaw","expectedDigest"]','["mode","origin","authOrigin","publishableKey","request","now","snapshotRaw","expectedDigest",...(Object.hasOwn(config,"draftSecret")?["draftSecret"]:[])]');
  const setup=` // Missing/malformed DEV-only runtime binding fails closed for drafts; original prepare routes stay available.
 const store=typeof config.draftSecret==="string"&&/^[a-f0-9]{64}$/.test(config.draftSecret)?createDraftStore({mode:"development",authOrigin:config.authOrigin,publishableKey:config.publishableKey,secret:config.draftSecret,baseRevision:baseline.baseRevision,snapshotDigest:baseline.snapshotDigest,verifySession,prepareEditorial:x=>prepare("editorial",x),request:config.request,now:config.now}):null;
 const draftOps=new Set(["draftSave","draftList","draftLoad","draftArchive"]);
 const asVersion=x=>{if(!/^(0|[1-9]|1[0-9]|20)$/.test(x))fail("INVALID_REQUEST");return Number(x);};
 const asBool=x=>{if(x!=="true"&&x!=="false")fail("INVALID_REQUEST");return x==="true";};
`;
  s=once(s,' const handler=createAdminHandler(',setup+' const handler=createAdminHandler(');
  const dispatch=`  if(draftOps.has(op)){
   if(!store)fail("DRAFT_WRITES_DISABLED");
   if(op==="draftSave")return store.save({...input,expectedVersion:asVersion(input.expectedVersion)});
   if(op==="draftList")return store.list(input);
   if(op==="draftLoad")return store.load(input);
   return store.archive({...input,expectedVersion:asVersion(input.expectedVersion),expectedArchived:asBool(input.expectedArchived),archived:asBool(input.archived)});
  }
`;
  return once(s,'  if(op==="prepare")return prepare("editorial",input);',dispatch+'  if(op==="prepare")return prepare("editorial",input);');
 }
 throw Error("UNKNOWN_SERVER_FILE");
}
function browser(s,p){
 if(p==="lcm-admin/dev-transport.js")return once(s,pathAnchor,expandedPaths);
 if(p==="lcm-admin/connected-client.js"){
  const entries=Object.entries(routes).map(([op,data])=>op+":"+JSON.stringify(data)).join(",");
  return once(s,'snapshot:["snapshot",[]],','snapshot:["snapshot",[]],'+entries+',');
 }
 if(p==="lcm-admin/admin-model.js"){
  const restore=`  // Only the connected draft client calls this after server revalidation and digest verification.
  function restoreValidatedDraft(bucket,value){
   if(!KEYS.includes(bucket)||changes().length)throw Error("CLEAN_BASE_REQUIRED");
   const next=copy(current);next[bucket]=copy(value);
   if(bucket==="ic"){for(const k of Object.keys(original.ic))if(!Array.isArray(next.ic?.[k])||next.ic[k].length<original.ic[k].length)throw Error("DELETE_NOT_SUPPORTED");}
   else if(bucket!=="intro"&&(!Array.isArray(next[bucket])||next[bucket].length<original[bucket].length))throw Error("DELETE_NOT_SUPPORTED");
   commit(next);
   if(!changes().length){resetAll();throw Error("NO_CHANGES");}
  }
`;
  s=once(s,"  function exportReview(){",restore+"  function exportReview(){");
  return once(s,"changes,exportReview,reset,resetAll,snapshot:", "changes,exportReview,reset,resetAll,restoreValidatedDraft,snapshot:");
 }
 if(p==="lcm-admin/dev-client.js"){
  return once(s,'  return Object.freeze({load,prepareEditorial,prepareAdmission,reset,current:()=>center?{sha,center}:null});','  const drafts=LCMDevDraftClient.create({httpClient,getCenter:()=>center,getSha:()=>sha,guarded,envelope,paths,baseRevision});\n  return Object.freeze({load,prepareEditorial,prepareAdmission,reset,drafts,current:()=>center?{sha,center}:null});');
 }
 if(p==="lcm-admin/admin-editor.js"){
  s=once(s,"let section=\"intro\",index=0,dirty=false,admission=null,uiEpoch=0;","let section=\"intro\",index=0,dirty=false,admission=null,uiEpoch=0,draftUI=null;");
  s=once(s,'$("connected-result").textContent="";}\n }\n function confirmDiscard', '$("connected-result").textContent="";}draftUI?.sync();\n }\n function confirmDiscard');
  s=once(s,'work.inert=flag; $("connected-load").disabled=flag;', 'work.inert=flag||work.hidden; $("connected-load").disabled=flag;');
  s=once(s,'!controller?.current();};\n  const clear=', '!controller?.current();draftUI?.sync();};\n  const clear=');
  s=once(s,'const clear=()=>{uiEpoch++;','const clear=()=>{uiEpoch++;draftUI?.clear();');
  s=once(s,'$("connected-rehearse").hidden=true;','draftUI=LCMDevDraftUI.mount({panel,controller,getDirty:()=>dirty,getPending:()=>pending,getEpoch:()=>uiEpoch,lock,onRestore:bucket=>{section=app.changes()[0]?.section||(bucket==="ic"?"ic.students":bucket);index=app.changes()[0]?.index??0;for(const id of ["query","domain-filter","year-filter"])$(id).value="";render();$("section-name").focus();}});\n   $("connected-rehearse").hidden=true;');
  s=once(s,'Revisão carregada. Somente preparação de propostas.','Revisão carregada. Rascunhos e preparação, sem publicação.');
  return s;
 }
 if(p==="auth-dev.html"){
  s=once(s,'<script src="lcm-admin/dev-client.js"></script>','<script src="lcm-admin/draft-client.js"></script><script src="lcm-admin/dev-client.js"></script><script src="lcm-admin/draft-ui.js"></script>');
  s=once(s,'<p class="notice">Os rascunhos são mantidos somente na memória da página e desaparecem ao fechá-la.</p>','<p class="notice">As alterações aplicadas ficam na memória até você salvá-las como rascunho persistente. Salvar não modifica o conteúdo público.</p>');
  s=once(s,'Nesta versão, as propostas são apenas preparadas e validadas. Não são gravadas no servidor nem publicadas. A revisão independente e a autorização formal continuam obrigatórias.','A validação de propostas não publica conteúdo. Para guardar uma alteração editorial, salve um rascunho na seção seguinte. A revisão independente e a autorização formal continuam obrigatórias para publicação.');
  s=once(s,'Ambiente restrito de homologação. Preparação de propostas, sem publicação.','Ambiente restrito de homologação. Rascunhos e preparação de propostas, sem publicação.');
  const section='<section class="review" aria-labelledby="draft-heading"><h2 id="draft-heading">Rascunhos persistentes</h2><p>Salve um conjunto de dados por vez. Para recuperar, descarte as alterações em memória após salvá-las. Arquivar preserva o histórico.</p><p id="draft-selected"></p><button id="draft-save-new" type="button" disabled>Salvar novo rascunho</button> <button id="draft-save-version" type="button" class="secondary" disabled>Salvar nova versão</button> <button id="draft-refresh" type="button" class="secondary" disabled>Consultar rascunhos</button><p id="draft-status" role="status" aria-live="polite"></p><ul id="draft-list"></ul></section>';
  return once(s,'<section class="review" aria-labelledby="observation-heading">',section+'<section class="review" aria-labelledby="observation-heading">');
 }
 throw Error("UNKNOWN_BROWSER_FILE");
}
const serverPaths=["tools/dev-worker/runtime.cjs","tools/content-review/dev-access-http.cjs","tools/content-review/admin-http.cjs","tools/content-review/dev-admin-http.cjs"];
const browserPaths=["lcm-admin/dev-transport.js","lcm-admin/connected-client.js","lcm-admin/admin-model.js","lcm-admin/dev-client.js","lcm-admin/admin-editor.js","auth-dev.html"];
function integrate(dest){
 const fsroot=path.resolve(dest),assets=path.join(fsroot,"dist-auth-preview");
 assert(fs.lstatSync(fsroot).isDirectory()&&!fs.lstatSync(fsroot).isSymbolicLink(),"PRIVATE_DIRECTORY_REQUIRED");
 assert(fs.existsSync(path.join(fsroot,"composition-receipt.json")),"COMPOSITION_REQUIRED");
 const staged=JSON.parse(fs.readFileSync(path.join(fsroot,"composition-receipt.json"),"utf8"));
 assert.equal(staged.status,"COMPOSED_PROTECTED_DEV_NOT_UPLOADED");assert.equal(staged.worker,"lcm-eceme-dev");assert.equal(staged.editorialWritesEnabled,false);assert.equal(staged.snapshotDigest,"431f3a5f9ce5f716cd8a83d1d4db19557ee4010043f5ce36970b3e12a164e943");
 const modifications=[...serverPaths.map(p=>[path.join(fsroot,p),server]),...browserPaths.map(p=>[path.join(assets,p),browser])].map(([p,fn],i)=>[p,fn(fs.readFileSync(p,"utf8"),i<serverPaths.length?serverPaths[i]:browserPaths[i-serverPaths.length])]);
 for(const [p,content] of modifications)fs.writeFileSync(p,content,{mode:0o600});
 fs.copyFileSync(path.resolve(__dirname,"../../03g9b/dev-drafts/worker-store.cjs"),path.join(fsroot,"tools/content-review/dev-draft-store.cjs"),fs.constants.COPYFILE_EXCL);
 for(const [from,to] of [["browser-client.js","draft-client.js"],["browser-ui.js","draft-ui.js"]])fs.copyFileSync(path.join(__dirname,from),path.join(assets,"lcm-admin",to),fs.constants.COPYFILE_EXCL);
 return Object.freeze({assetIncrement:2,serverIncrement:1,draftOnly:true,editorialWritesEnabled:false,deployEnabled:false});
}
module.exports={server,browser,integrate,serverPaths,browserPaths,routes};
