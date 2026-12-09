"use strict";
(()=>{
 const $=id=>document.getElementById(id),snap=globalThis.LCMSnapshot;
 const drafts=Object.fromEntries(["news","events"].map(bucket=>[bucket,LCMDrafts.createDraft({bucket,baseSha:snap.baseSha,rows:snap[bucket],assets:snap.assets})]));
 const langs=["pt","en","es"],names={pt:"Português",en:"English",es:"Español"};
 const form=$("editor"),fields=$("fields"),select=$("record");
 let bucket="news",index=0,dirty=false;
 const draft=()=>drafts[bucket],trans=()=>({pt:"",en:"",es:""});
 const blank=()=>bucket==="news"?{title:trans(),desc:trans(),image:""}:{active:true,day:"",month:trans(),type:trans(),title:trans(),desc:trans(),time:"",material_link:""};
 const note=(msg,error=false)=>{$("status").textContent=msg;$("status").className=error?"error":"ok";};
 function field(parent,id,label,value,{kind="input",options,required=true}={}){
  const wrapper=document.createElement("label");wrapper.textContent=label;
  const el=document.createElement(kind==="textarea"?"textarea":options?"select":"input");
  el.id=id;el.name=id;el.required=required;
  if(options){for(const item of options){const op=document.createElement("option");op.value=item;op.textContent=item||"Selecione";el.append(op);}}
  if(kind==="checkbox"){el.type="checkbox";el.checked=value;el.required=false;}
  else {el.value=value??"";if(kind==="textarea")el.maxLength=12000;else if(!options)el.maxLength=12000;}
  wrapper.append(el);parent.append(wrapper);
 }
 function renderFields(row){
  fields.replaceChildren();
  if(bucket==="events"){
   const id=document.createElement("p");id.textContent="ID: "+(row.id??"Atribuído ao aplicar");fields.append(id);
   field(fields,"active","Ativo (metadado; não oculta o evento no portal atual)",row.active,{kind:"checkbox",required:false});
   field(fields,"day","Dia",row.day);field(fields,"time","Horário",row.time);
   field(fields,"material_link","Link HTTPS do material (referência legada pode ser mantida)",row.material_link);
  }else{
   const options=["",...snap.assets.filter(x=>/^[a-z0-9_-]+\.png$/.test(x))];
   if(row.image&&!options.includes(row.image))options.unshift(row.image);
   field(fields,"image","Imagem já autorizada",row.image,{options:[...new Set(options)]});
  }
  for(const l of langs){
   const fs=document.createElement("fieldset"),legend=document.createElement("legend");legend.textContent=names[l];fs.append(legend);
   if(bucket==="events"){field(fs,"month-"+l,"Mês",row.month[l]);field(fs,"type-"+l,"Tipo de evento",row.type[l]);}
   field(fs,"title-"+l,"Título",row.title[l]);field(fs,"desc-"+l,"Descrição",row.desc[l],{kind:"textarea"});fields.append(fs);
  }
  dirty=false;preview();
 }
 const value=id=>$(id).value;
 const languageObject=key=>Object.fromEntries(langs.map(l=>[l,value(key+"-"+l)]));
 function readForm(){
  const title=languageObject("title"),desc=languageObject("desc");
  if(bucket==="news")return {title,desc,image:value("image")};
  const row={active:$("active").checked,day:value("day"),month:languageObject("month"),type:languageObject("type"),title,desc,time:value("time"),material_link:value("material_link")};
  if(index>=0)row.id=draft().list()[index].id;
  return row;
 }
 function preview(){
  const l=value("preview-lang"),r=readForm();
  $("preview-title").textContent=r.title[l]||"Sem título";
  $("preview-description").textContent=r.desc[l]||"Sem descrição";
  $("preview-detail").textContent=bucket==="news"?(r.image||"Sem imagem"):[r.day,r.month[l],r.time,r.type[l]].filter(Boolean).join(" · ");
 }
 function summary(){
  let changed=false;try{draft().exportChange();changed=true;}catch{}
  $("summary").textContent=draft().list().length+" registro(s) · "+(changed?"Alterações aplicadas ao rascunho":"Sem alterações aplicadas")+(dirty?" · Formulário ainda não aplicado":"");
  $("export").disabled=!changed||dirty;
 }
 function openRecord(i){
  index=i;const rows=draft().list();select.replaceChildren();
  rows.forEach((r,n)=>{const opt=document.createElement("option");opt.value=String(n);opt.textContent=r.title.pt;select.append(opt);});
  if(i<0){const opt=document.createElement("option");opt.value="-1";opt.textContent="Novo registro (não aplicado)";select.append(opt);}
  select.value=String(i);$("form-title").textContent=i<0?"Novo registro":"Editar registro";
  renderFields(i<0?blank():rows[i]);summary();
 }
 function discardForm(){return !dirty||window.confirm("Descartar alterações ainda não aplicadas ao formulário?");}
 $("bucket").addEventListener("change",()=>{if(!discardForm()){$("bucket").value=bucket;return;}bucket=value("bucket");openRecord(draft().list().length?0:-1);note("");});
 select.addEventListener("change",()=>{const i=Number(select.value);if(!discardForm()){select.value=String(index);return;}openRecord(i);note("");});
 $("new").addEventListener("click",()=>{if(discardForm()){openRecord(-1);note("");}});
 form.addEventListener("input",()=>{dirty=true;preview();summary();});
 $("preview-lang").addEventListener("change",preview);
 form.addEventListener("submit",e=>{e.preventDefault();try{const r=readForm();if(index<0){draft().append(r);index=draft().list().length-1;}else draft().update(index,r);openRecord(index);note("Alteração aplicada ao rascunho. Nada foi publicado.");}catch{note("Conteúdo inválido. Confira os três idiomas, a imagem ou o link e os campos obrigatórios.",true);}});
 $("reset").addEventListener("click",()=>{if(!window.confirm("Descartar todas as alterações desta seção?"))return;draft().reset();openRecord(draft().list().length?0:-1);note("Rascunho descartado.");});
 $("export").addEventListener("click",()=>{if(dirty)return;try{const change=draft().exportChange(),blob=new Blob([JSON.stringify(change,null,2)+"\n"],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="lcm-proposta-"+bucket+".json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);note("Proposta exportada. Nenhuma alteração no GitHub.");}catch{note("Não há alteração válida para exportar.",true);}});
 $("sha").textContent=snap.baseSha;openRecord(draft().list().length?0:-1);
})();
