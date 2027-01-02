/* Editor-integrated UI: only persistent drafts, never changes to public content. */
(function(root){
 "use strict";
 const labels={"data_intro.json":"Apresentação","data_news.json":"Notícias","data_events.json":"Eventos","data_domains.json":"Domínios","data_researchers.json":"Pesquisadores","data_coordinators.json":"Coordenadores","data_emeriti.json":"Eméritos","data_publications.json":"Publicações","data_theses.json":"Teses e trabalhos","data_ic.json":"Iniciação científica"};
 const message={conflict:"Conflito de versão. Atualize a lista e recupere a versão vigente antes de tentar novamente.",limit:"Limite de rascunhos ou versões atingido.",archived:"Rascunho arquivado. Reative-o antes de atualizar.",not_found:"Rascunho não encontrado ou arquivado.",stale:"Rascunho vinculado a uma revisão anterior. A recuperação automática está bloqueada."};
 function mount({panel,controller,getDirty,getPending,getEpoch,lock,onRestore}){
  const $=id=>panel.querySelector("#"+id),drafts=controller.drafts;
  const save=$("draft-save-new"),update=$("draft-save-version"),refresh=$("draft-refresh"),list=$("draft-list"),status=$("draft-status"),selection=$("draft-selected");
  if(![save,update,refresh,list,status,selection].every(Boolean)||!drafts)throw Error("DRAFT_UI_MISSING");
  let rows=[],selected=null,active=false;
  const say=s=>{status.textContent=s;};
  function can(){return !getPending()&&!!controller.current();}
  function clean(){return can()&&!getDirty()&&!controller.current().center.changes().length;}
  function sync(){
   const path=drafts.currentPath(),ready=can(),editable=ready&&!getDirty()&&!!path;
   save.disabled=!editable;update.disabled=!editable||!selected||selected.archived||selected.stale||selected.path!==path||selected.version>=20;
   refresh.disabled=!ready;
   selection.textContent=selected?"Selecionado: "+labels[selected.path]+" · versão "+selected.version+(selected.archived?" · arquivado":""):"Nenhum rascunho persistente selecionado.";
   for(const item of list.querySelectorAll("button"))item.disabled=getPending()||!ready||(item.dataset.restore==="true"&&!clean())||item.dataset.blocked==="true";
  }
  function draw(){
   list.replaceChildren();
   if(!rows.length){const li=document.createElement("li");li.textContent="Nenhum rascunho localizado.";list.append(li);}
   for(const d of rows){
    const li=document.createElement("li"),txt=document.createElement("p");
    txt.textContent=labels[d.path]+" · versão "+d.version+" · "+new Date(d.savedAt).toLocaleString("pt-BR")+(d.archived?" · Arquivado":"")+(d.stale?" · Revisão anterior":"");li.append(txt);
    const restore=document.createElement("button");restore.type="button";restore.className="secondary";restore.textContent="Recuperar";restore.dataset.restore="true";if(d.archived||d.stale)restore.dataset.blocked="true";
    restore.addEventListener("click",()=>{if(!clean()||d.archived||d.stale)return;void perform(async()=>{
     const r=await drafts.restore(d.id);return r;
    },r=>{if(r.status!=="found"){say(message[r.status]||"Recuperação não confirmada.");return;}selected=r.draft;onRestore(r.bucket);say("Rascunho recuperado; conteúdo original do site preservado.");});});
    const archive=document.createElement("button");archive.type="button";archive.className="secondary";archive.textContent=d.archived?"Reativar":"Arquivar";
    archive.addEventListener("click",()=>{if(!can())return;void perform(()=>drafts.archive(d,!d.archived),r=>{if(r.status!=="changed"){say(message[r.status]||"Operação não confirmada.");return;}rows=rows.map(x=>x.id===r.draft.id?r.draft:x);if(selected?.id===r.draft.id)selected=r.draft;draw();say(r.draft.archived?"Rascunho arquivado; histórico mantido.":"Rascunho reativado.");});});
    li.append(restore,archive);list.append(li);
   }sync();
  }
  async function perform(fn,done){
   if(active||!can())return;active=true;const epoch=getEpoch();lock(true);say("Processando…");
   try{const r=await fn();if(epoch!==getEpoch())return;done(r);}
   catch(e){if(epoch!==getEpoch())return;say(e.message==="DRAFT_WRITES_DISABLED"?"Armazenamento persistente ainda não habilitado.":e.message==="CLEAN_BASE_REQUIRED"?"Descarte ou salve as alterações em memória antes de recuperar.":"Operação não confirmada. Atualize a lista antes de repetir; alterações locais preservadas.");}
   finally{active=false;lock(false);sync();}
  }
  function saved(r){
   if(r.status!=="saved"){say(message[r.status]||"Gravação não confirmada.");return;}
   selected=r.draft;rows=[selected,...rows.filter(d=>d.id!==selected.id)];draw();say("Rascunho salvo no servidor. Nenhuma publicação realizada.");
  }
  save.addEventListener("click",()=>{if(save.disabled)return;void perform(()=>drafts.save({id:root.crypto.randomUUID(),expectedVersion:0}),saved);});
  update.addEventListener("click",()=>{if(update.disabled)return;const d=selected;void perform(()=>drafts.save({id:d.id,expectedVersion:d.version}),saved);});
  refresh.addEventListener("click",()=>{if(refresh.disabled)return;void perform(()=>drafts.list(),items=>{rows=items;if(selected)selected=items.find(d=>d.id===selected.id&&d.version===selected.version)||null;draw();say(items.length+" rascunho(s) localizado(s).");});});
  return Object.freeze({sync,clear(){rows=[];selected=null;list.replaceChildren();say("");sync();}});
 }
 root.LCMDevDraftUI=Object.freeze({mount});
})(globalThis);
