/* Private admin candidate. No direct network, credentials, or HTML interpolation. */
(function(root){
 "use strict";
 const label={submitted:"Aguardando revisão",approved:"Aprovada",rejected:"Rejeitada",simulation_pending:"Simulação pendente",simulation_complete:"Simulação concluída",reconciliation_required:"Reconciliação necessária"};
 const digest=/^[a-f0-9]{64}$/;
 function mount({panel,client}){
  if(!panel||typeof client?.inspect!=="function"||typeof client?.review!=="function")throw Error("REVIEW_CLIENT_REQUIRED");
  const doc=panel.ownerDocument;
  const el=(tag,value,parent)=>{const n=doc.createElement(tag);if(value!==undefined)n.textContent=String(value);if(parent)parent.append(n);return n;};
  const section=el("section",undefined,panel);section.className="review";section.setAttribute("aria-label","Revisão editorial");
  el("h2","Revisão editorial",section);
  el("p","Consulte uma proposta por seu identificador. A decisão não publica conteúdo no portal.",section);
  const field=el("label","Identificador da proposta",section),input=el("input",undefined,field);input.type="text";input.maxLength=64;input.autocomplete="off";input.spellcheck=false;
  const load=el("button","Consultar proposta",section);load.type="button";
  const status=el("p","",section);status.setAttribute("role","status");status.setAttribute("aria-live","polite");
  const details=el("div",undefined,section),controls=el("div",undefined,section);
  const checkLabel=el("label",undefined,controls),check=el("input",undefined,checkLabel);check.type="checkbox";el("span"," Conferi as alterações e a versão indicada.",checkLabel);
  const approve=el("button","Aprovar proposta",controls),reject=el("button","Rejeitar proposta",controls);approve.type=reject.type="button";reject.className="secondary";
  let view=null,busy=false,epoch=0;
  function sync(){load.disabled=busy||!digest.test(input.value||"");input.disabled=busy;check.disabled=busy||!view?.canReview;approve.disabled=reject.disabled=busy||!view?.canReview||!check.checked;controls.hidden=!view?.canReview;}
  function clear(){epoch++;view=null;busy=false;check.checked=false;details.replaceChildren();status.textContent="";sync();}
  function valueText(x){return x===null?"—":typeof x==="string"?x:JSON.stringify(x,null,2);}
  function display(v){
   details.replaceChildren();el("h3",v.path==="data_news.json"?"Notícias":"Eventos",details);
   el("p","Situação: "+label[v.state]+" · Versão "+v.version,details);
   el("p","Base canônica: "+v.baseSha,details);el("p","Identificador: "+v.digest,details);el("p","Plano verificado: "+v.planDigest,details);
   el("h3","Alterações",details);
   for(const c of v.changes){
    el("h4",(c.operation==="append"?"Inclusão":"Alteração")+" · Registro "+(c.index+1),details);
    const table=el("table",undefined,details),thead=el("thead",undefined,table),header=el("tr",undefined,thead);
    for(const t of ["Campo","Conteúdo vigente","Conteúdo proposto"]){const th=el("th",t,header);th.scope="col";}
    const tbody=el("tbody",undefined,table);
    for(const f of c.fields){
     const tr=el("tr",undefined,tbody);el("th",f.field,tr).scope="row";
     for(const val of [f.before,f.after])el("pre",valueText(val),el("td",undefined,tr)).className="review-value";
    }
   }
   el("h3","Histórico",details);
   const list=el("ol",undefined,details);
   for(const h of v.history)el("li",label[h.operation]+" · "+(h.actorRole==="author"?"Autor":"Revisor")+" · "+new Date(h.at).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})+" (Brasília)",list);
   if(!v.canReview)el("p",v.own?"O autor não pode decidir sobre a própria proposta.":"A proposta não está disponível para decisão.",details);
  }
  function valid(v,id){return v&&v.digest===id&&digest.test(v.planDigest||"")&&digest.test(v.contentDigest||"")&&/^[a-f0-9]{40}$/.test(v.baseSha||"")&&["data_news.json","data_events.json"].includes(v.path)&&Object.hasOwn(label,v.state)&&Number.isInteger(v.version)&&v.version>=1&&v.version<=20&&v.publicationEnabled===false&&v.writeEnabled===false&&v.deployEnabled===false&&v.mergeEnabled===false&&typeof v.own==="boolean"&&typeof v.canReview==="boolean"&&(!v.canReview||(!v.own&&v.state==="submitted"&&v.confirmation&&Number.isSafeInteger(v.confirmation.issued)&&digest.test(v.confirmation.proof||"")))&&Array.isArray(v.changes)&&v.changes.length>0&&v.changes.length<=20&&v.changes.every(c=>Number.isInteger(c.index)&&c.index>=0&&["append","update"].includes(c.operation)&&Array.isArray(c.fields)&&c.fields.length>0&&c.fields.every(f=>typeof f.field==="string"&&Object.hasOwn(f,"before")&&Object.hasOwn(f,"after")))&&Array.isArray(v.history)&&v.history.length>0&&v.history.length<=10&&v.history.every(h=>Object.hasOwn(label,h.operation)&&["author","reviewer"].includes(h.actorRole)&&Number.isFinite(Date.parse(h.at)));}
  input.oninput=()=>{clear();};
  check.onchange=sync;
  load.onclick=async()=>{
   if(busy||!digest.test(input.value||""))return;
   clear();const id=input.value,token=epoch;busy=true;status.textContent="Consultando proposta…";sync();
   try{const v=await client.inspect({proposalDigest:id});if(token!==epoch)return;if(!valid(v,id))throw Error("INVALID_VIEW");view=JSON.parse(JSON.stringify(v));display(view);status.textContent="Comparação verificada.";}
   catch(e){if(token===epoch){view=null;details.replaceChildren();const code=e?.code||e?.message;status.textContent=code==="CANONICAL_RATE_LIMITED"?"O GitHub atingiu o limite de consultas. Aguarde antes de tentar novamente.":code==="CANONICAL_AUTH_UNCONFIRMED"?"Credencial de leitura canônica indisponível. Contate a administração.":code==="CANONICAL_UPSTREAM_UNAVAILABLE"?"A base canônica está temporariamente indisponível. Tente novamente mais tarde.":"Não foi possível consultar a proposta. Verifique o identificador e a sessão.";}}
   finally{if(token===epoch){busy=false;sync();}}
  };
  async function decide(decision){
   if(busy||!view?.canReview||!check.checked)return;
   const v=view,token=++epoch;busy=true;view=null;check.checked=false;status.textContent="Registrando decisão…";sync();
   try{const result=await client.review({proposalDigest:v.digest,confirmedDigest:v.digest,confirmedPlanDigest:v.planDigest,confirmation:v.confirmation,decision});
    if(token!==epoch)return;
    if(result?.digest!==v.digest||result.state!==(decision==="approve"?"approved":"rejected")||result.publicationEnabled!==false||result.writeEnabled!==false||result.mergeEnabled!==false||result.deployEnabled!==false)throw Error("UNCONFIRMED");
    details.replaceChildren();status.textContent=(decision==="approve"?"Proposta aprovada.":"Proposta rejeitada.")+" Nenhum conteúdo foi publicado. Consulte novamente para ver o histórico.";
   }catch{if(token===epoch){details.replaceChildren();status.textContent="Decisão não confirmada. Consulte novamente a situação antes de qualquer nova tentativa.";}}
   finally{if(token===epoch){busy=false;sync();}}
  }
  approve.onclick=()=>decide("approve");reject.onclick=()=>decide("reject");sync();
  return Object.freeze({selectDigest:id=>{clear();input.value=digest.test(id||"")?id:"";sync();},clear:()=>{input.value="";clear();},destroy:()=>{clear();section.remove();}});
 }
 const api=Object.freeze({mount});
 if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.LCMDevPublicationReview=api;
})(globalThis);
