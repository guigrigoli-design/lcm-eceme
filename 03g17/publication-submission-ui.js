/* DEV candidate: selection -> preparation -> explicit submission, never publication. */
(function(root){
 "use strict";
 const dig=/^[a-f0-9]{64}$/,uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
 const paths={"data_news.json":"Notícias","data_events.json":"Eventos"};
 function mount({panel,client,onSubmitted}){
  if(!panel||typeof client?.prepareProposal!=="function"||typeof client?.submit!=="function"||typeof onSubmitted!=="function")throw Error("SUBMISSION_CLIENT_REQUIRED");
  const doc=panel.ownerDocument,el=(tag,text,parent)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=String(text);parent?.append(n);return n;};
  const section=el("section",undefined,panel);section.className="review";section.setAttribute("aria-label","Submissão para revisão");
  el("h2","Submissão para revisão",section);
  const selected=el("p","Selecione um rascunho de Notícias ou Eventos na lista.",section),prepare=el("button","Preparar proposta",section);prepare.type="button";
  const details=el("div",undefined,section),label=el("label",undefined,section),ack=el("input",undefined,label);ack.type="checkbox";el("span"," Confirmo a submissão desta versão para revisão independente.",label);
  const submit=el("button","Submeter para revisão",section);submit.type="button";
  const status=el("p","",section);status.setAttribute("role","status");status.setAttribute("aria-live","polite");
  let draft=null,proposal=null,epoch=0,busy=false;
  const sync=()=>{prepare.disabled=busy||!draft;ack.disabled=busy||!proposal;submit.disabled=busy||!proposal||!ack.checked;label.hidden=!proposal;submit.hidden=!proposal;};
  function clear(){epoch++;busy=false;draft=null;proposal=null;ack.checked=false;selected.textContent="Selecione um rascunho de Notícias ou Eventos na lista.";details.replaceChildren();status.textContent="";sync();}
  function select(d){
   clear();if(!d||!uuid.test(d.id||"")||!Object.hasOwn(paths,d.path)||!Number.isInteger(d.version)||d.version<1||d.version>20||!dig.test(d.contentDigest||"")||d.archived!==false||d.stale!==false)return;
   draft={id:d.id,path:d.path,version:d.version,contentDigest:d.contentDigest};selected.textContent=paths[d.path]+" · versão "+d.version+" · "+d.id;sync();
  }
  const req=d=>({id:d.id,expectedVersion:d.version,expectedContentDigest:d.contentDigest});
  const flags=v=>v?.publicationEnabled===false&&v.writeEnabled===false&&v.mergeEnabled===false&&v.deployEnabled===false&&v.requiresHumanReview===true;
  prepare.onclick=async()=>{
   if(busy||!draft)return;const d=draft,t=++epoch;busy=true;proposal=null;ack.checked=false;details.replaceChildren();status.textContent="Preparando proposta…";sync();
   try{const p=await client.prepareProposal(req(d));if(t!==epoch)return;
    if(!flags(p)||p.draftId!==d.id||p.path!==d.path||p.version!==d.version||p.contentDigest!==d.contentDigest||!dig.test(p.proposalDigest||"")||!dig.test(p.reviewPlanDigest||"")||!/^[a-f0-9]{40}$/.test(p.canonicalRevision||"")||!Array.isArray(p.changes)||!p.changes.length||p.changes.length>20||p.changes.some(c=>!Number.isInteger(c.index)||c.index<0||!["append","update"].includes(c.operation)||!Array.isArray(c.fields)||!c.fields.length||c.fields.some(f=>typeof f!=="string")))throw Error("INVALID_PROPOSAL");
    proposal=JSON.parse(JSON.stringify(p));el("p","Base canônica: "+p.canonicalRevision,details);el("p","Proposta: "+p.proposalDigest,details);
    const list=el("ul",undefined,details);for(const c of p.changes)el("li",(c.operation==="append"?"Inclusão":"Alteração")+" · Registro "+(c.index+1)+" · "+c.fields.join(", "),list);
    status.textContent="Proposta preparada. Confira a versão antes de submeter.";
   }catch(e){if(t===epoch){
    const code=e?.code||e?.message;
    const msg={
     CANONICAL_RATE_LIMITED:"O GitHub atingiu o limite de consultas. Aguarde antes de tentar novamente.",
     CANONICAL_AUTH_UNCONFIRMED:"Credencial de leitura canônica indisponível. Contate a administração.",
     CANONICAL_UPSTREAM_UNAVAILABLE:"A base canônica está temporariamente indisponível. Tente novamente mais tarde.",
     CANONICAL_READ_UNCONFIRMED:"Não foi possível confirmar a leitura da base canônica. Tente novamente mais tarde.",
     CANONICAL_REPOSITORY_MISMATCH:"Identidade da base canônica não confirmada.",
     CANONICAL_BLOB_MISMATCH:"Integridade da base canônica não confirmada.",
     CANONICAL_ASSET_MISMATCH:"Inventário de imagens da base canônica não confirmado.",
     STALE_BASE:"A revisão canônica mudou. A homologação deve ser atualizada.",
     REBASE_CONFLICT:"O rascunho não coincide com a revisão canônica; é necessária conciliação.",
     DRAFT_UNAVAILABLE:"Rascunho indisponível. Atualize a lista e selecione a versão vigente.",
     STALE_DRAFT:"A versão do rascunho mudou. Atualize a lista.",
     DRAFT_STORE_UNCONFIRMED:"Não foi possível confirmar a leitura segura do rascunho.",
     SERVICE_UNCONFIRMED:"Serviço de preparação não confirmado."
    };
    status.textContent=Object.hasOwn(msg,code)?msg[code]:"Preparação não confirmada. Atualize a lista de rascunhos e selecione a versão vigente.";draft=null;
   }}
   finally{if(t===epoch){busy=false;sync();}}
  };
  ack.onchange=sync;
  submit.onclick=async()=>{
   if(busy||!proposal||!draft||!ack.checked)return;const p=proposal,d=draft,t=++epoch;busy=true;proposal=null;draft=null;ack.checked=false;status.textContent="Submetendo proposta…";sync();
   try{const result=await client.submit({...req(d),approvedDigest:p.proposalDigest});if(t!==epoch)return;
    if(!flags(result)||result.digest!==p.proposalDigest||result.state!=="submitted")throw Error("UNCONFIRMED");
    details.replaceChildren();status.textContent="Proposta submetida. Aguardando revisão independente. Nenhuma publicação realizada.";onSubmitted(result.digest);
   }catch{if(t===epoch){details.replaceChildren();status.textContent="Submissão não confirmada. Consulte a proposta "+p.proposalDigest+" antes de tentar novamente.";onSubmitted(p.proposalDigest);}}
   finally{if(t===epoch){busy=false;sync();}}
  };
  sync();return Object.freeze({select,clear});
 }
 const api=Object.freeze({mount});if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.LCMDevPublicationSubmission=api;
})(globalThis);
