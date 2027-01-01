(function(root){"use strict";
 const ORIGIN="https://lcm-eceme-dev.guigrigoli.workers.dev",ROUTE="/api/admin/publication/observe",dig=/^[a-f0-9]{64}$/;
 function mount({panel,sessionProvider}){
  if(location.origin!==ORIGIN||!panel||typeof sessionProvider?.getToken!=="function")throw Error("DEV_OBSERVER_BROWSER_REQUIRED");
  const doc=panel.ownerDocument;const el=(tag,text,parent)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;parent.append(n);return n;};
  const box=el("section",undefined,panel);box.setAttribute("aria-label","Observação de propostas");
  el("h2","Observação de propostas",box);el("p","Consulta somente em leitura. Não autoriza revisão ou publicação.",box);
  const label=el("label","Identificador da proposta ",box),input=el("input",undefined,label);input.maxLength=64;input.autocomplete="off";input.spellcheck=false;
  const button=el("button","Consultar proposta",box);button.type="button";
  const status=el("p","",box);status.setAttribute("role","status");const details=el("div",undefined,box);
  let epoch=0,busy=false;
  const sync=()=>{button.disabled=busy||!dig.test(input.value);input.disabled=busy;};
  function clear(){epoch++;busy=false;details.replaceChildren();status.textContent="";sync();}
  input.oninput=clear;
  button.onclick=async()=>{
   if(busy||!dig.test(input.value))return;clear();const id=input.value,e=epoch;busy=true;sync();status.textContent="Consultando…";
   try{
    const token=await sessionProvider.getToken();if(e!==epoch)return;if(typeof token!=="string"||!token)throw Error("AUTH_REQUIRED");
    const r=await fetch(ROUTE,{method:"POST",credentials:"same-origin",redirect:"error",cache:"no-store",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({proposalDigest:id})});
    if(e!==epoch)return;if(!r.ok)throw Error("OBSERVATION_UNCONFIRMED");
    const v=(await r.json()).data;if(e!==epoch)return;
    if(!v||v.kind!=="lcm-dev-observation-v1"||v.proposalDigest!==id||!["submitted","approved","rejected"].includes(v.state)||!["data_news.json","data_events.json"].includes(v.path)||!Number.isInteger(v.version)||v.version<1||!Number.isInteger(v.changeCount)||v.changeCount<1||typeof v.draftCurrent!=="boolean"||v.readOnly!==true||v.requiresHumanReview!==true||["independentHumanReviewConfirmed","publicationEnabled","writeEnabled","mergeEnabled","deployEnabled","retryAllowed"].some(k=>v[k]!==false))throw Error("INVALID_VIEW");
    const states={submitted:"Submetida",approved:"Aprovada no histórico",rejected:"Rejeitada no histórico"};
    el("p",states[v.state]+" · "+(v.path==="data_news.json"?"Notícias":"Eventos")+" · Versão "+v.version,details);
    el("p","Alterações verificadas: "+v.changeCount,details);el("p",v.draftCurrent?"Rascunho ativo.":"Rascunho não ativo.",details);
    el("p","Publicação bloqueada.",details);status.textContent="Observação verificada.";
   }catch{if(e===epoch){details.replaceChildren();status.textContent="Não foi possível confirmar a observação. Verifique a sessão e o identificador.";}}
   finally{if(e===epoch){busy=false;sync();}}
  };
  sync();return Object.freeze({invalidate(){input.value="";clear();}});
 }
 root.LCMDevObserverBrowser=Object.freeze({mount});
})(globalThis);
