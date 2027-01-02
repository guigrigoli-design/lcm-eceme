(function(){
"use strict";
const $=id=>document.getElementById(id);
const show=(id,yes)=>{$(id).hidden=!yes;};
const locale=window.LcmAuthI18n;
let language=locale.valid(new URLSearchParams(location.search).get("lang"));
const institutional=window.LCM_DEV_AUTH?.presentation==="institutional";
const bindings=new Map();
const tr=(key,vars)=>locale.translate(language,key,vars);
function ltext(node,key,vars){bindings.set(node,()=>tr(key,vars));node.textContent=tr(key,vars);}
function ldynamic(node,fn){bindings.set(node,fn);node.textContent=fn();}
function setLanguage(lang){language=locale.valid(lang);document.documentElement.lang=language==="pt"?"pt-BR":language;document.title="LCM | "+tr("Acesso institucional");for(const [node,fn] of bindings){if(node.isConnected)node.textContent=fn();else bindings.delete(node);} $("auth-language").value=language;}
for(const node of document.querySelectorAll("h1,h2,h3,label,button,legend,p,option,a,span")){
 const key=node.textContent.trim();if(node.childElementCount===0&&Object.hasOwn(locale.catalog,key))ltext(node,key);
}
$("auth-language").onchange=e=>setLanguage(e.target.value);
if(institutional){ltext($("environment-title"),"ECEME — Acesso institucional");ltext($("invite-description"),"Envie convites somente a pesquisadores e coordenadores autorizados.");}
if(window.LCM_DEV_AUTH?.environment==="production-candidate"){ltext($("environment-notice"),"Acesso restrito a usuários autorizados. Não compartilhe suas credenciais.");$("invite-mode").hidden=true;}
setLanguage(language);
const roles={researcher:"Pesquisador",coordinator:"Coordenador",administrator:"Administrador"};
let inviteEpoch=0,profilesEpoch=0;
function render(s){
 const isAdmin=s.phase==="authorized"&&s.profile?.role==="administrator";
 show("admin-invite",isAdmin&&window.LCM_DEV_AUTH?.invitesEnabled===true);
 show("admin-profiles",isAdmin);
 if(!isAdmin){profilesEpoch++;$("profiles-list").replaceChildren();ltext($("profiles-status"),"");$("profiles-refresh").disabled=false;}
 if(!isAdmin){inviteEpoch++;$("invite-form").reset();ltext($("invite-status"),"");$("invite-submit").disabled=false;}
 for(const [id,phase] of [["login","login"],["enroll","enroll"],["challenge","challenge"],["setup","password"],["authorized","authorized"]])show(id,s.phase===phase);
 show("logout",["enroll","challenge","password","authorized"].includes(s.phase));
 ltext($("status"),s.error||s.message||(s.phase==="busy"?"Validando...":""));
 ltext($("secret"),s.secret?"Insira esta chave manualmente no autenticador: {{secret}}":"",{secret:s.secret});
 ldynamic($("profile"),()=>s.profile?s.profile.name+" — "+tr(roles[s.profile.role]||"Perfil"):"");
 $("optional-mfa").hidden=s.profile?.role==="administrator";
}
if(!window.supabase?.createClient){render({phase:"login",error:"Serviço de autenticação indisponível."});$("login").querySelectorAll("input,button").forEach(e=>e.disabled=true);return;}
const callback=new URLSearchParams(location.hash.slice(1));
const setupLink=["invite","recovery"].includes(callback.get("type"));
if(!window.LCM_DEV_AUTH||!["local-test","development","production-candidate"].includes(window.LCM_DEV_AUTH.environment)||(window.LCM_DEV_AUTH.environment==="development"&&(location.origin!=="https://lcm-eceme-dev.guigrigoli.workers.dev"||window.LCM_DEV_AUTH.url!=="https://myfgimscxvczmkhxunij.supabase.co"))||(window.LCM_DEV_AUTH.environment==="production-candidate"&&(location.origin!=="https://cienciasmilitares.org"||window.LCM_DEV_AUTH.url!=="https://fskzxgkvblyltxkkjmqs.supabase.co"))){render({phase:"login",error:"Ambiente de homologação não configurado."});$("login").querySelectorAll("input,button").forEach(e=>e.disabled=true);return;}
const invitesEnabled=LCM_DEV_AUTH.invitesEnabled===true;
const profilesReadOnly=LCM_DEV_AUTH.profileWritesEnabled===false;
if(invitesEnabled)ltext($("invite-mode"),"Convites restritos à homologação autorizada.");
const client=window.supabase.createClient(LCM_DEV_AUTH.url,LCM_DEV_AUTH.publishableKey,{auth:{persistSession:false,autoRefreshToken:true,detectSessionInUrl:true,flowType:"implicit"}});
const controller=createLcmAuthController(client,render);
let setupPending=setupLink,setupStarted=false,callbackEpoch=0;
async function verifySetupSession(){
 if(setupStarted)return;
 setupStarted=true;
 const epoch=++callbackEpoch;
 try{
  const {data:{user},error}=await client.auth.getUser();
  if(epoch!==callbackEpoch)return;
  if(error||!user)throw Error("identity");
  const {data:rows,error:profileError}=await client.rpc("lcm_access_context");
  if(epoch!==callbackEpoch)return;
  if(profileError||!Array.isArray(rows)||rows.length!==1||rows[0].user_id!==user.id)throw Error("profile");
  if(location.hash)history.replaceState(null,"",location.pathname+location.search);
  controller.passwordSetup();
 }catch{
  if(epoch!==callbackEpoch)return;
  if(location.hash)history.replaceState(null,"",location.pathname+location.search);
  await controller.logout();
  ltext($("status"),"Link inválido ou conta sem autorização. Solicite novas instruções.");
 }
}
client.auth.onAuthStateChange((event,session)=>{
 if(event==="SIGNED_OUT"){callbackEpoch++;setupPending=false;setupStarted=false;controller.signedOut();}
 else if(event==="PASSWORD_RECOVERY"&&session){setupPending=true;setTimeout(verifySetupSession,0);}
 else if((event==="INITIAL_SESSION"||event==="SIGNED_IN")&&session&&setupPending){setTimeout(verifySetupSession,0);}
 else if(event==="INITIAL_SESSION"&&session){setTimeout(()=>controller.resolve(),0);}
 else if(event==="TOKEN_REFRESHED"&&controller.state.phase==="authorized"){setTimeout(()=>controller.resolve(),0);}
});
$("login").onsubmit=e=>{e.preventDefault();const pw=$("password").value;$("password").value="";controller.login($("email").value,pw);};
$("recover").onclick=()=>{if($("email").reportValidity())controller.recover($("email").value,location.origin+location.pathname);};
$("start-mfa").onclick=()=>controller.startMfa();
$("optional-mfa").onclick=()=>controller.startMfa();
$("challenge").onsubmit=e=>{e.preventDefault();const code=$("code").value;$("code").value="";controller.verify(code);};
$("setup").onsubmit=e=>{e.preventDefault();const pw=$("new-password").value;$("new-password").value="";controller.setPassword(pw);};
$("invite-form").onsubmit=async e=>{
 e.preventDefault();
 if(!invitesEnabled||!isAdmin()||$("invite-submit").disabled)return;
 const input={email:$("invite-email").value.trim().toLowerCase(),displayName:$("invite-name").value.trim(),role:$("invite-role").value,domainId:Number($("invite-domain").value)};
 if(!input.displayName||!["researcher","coordinator"].includes(input.role)||![1,2,3].includes(input.domainId)){ltext($("invite-status"),"Verifique os campos.");return;}
 if(!window.confirm(tr(institutional?"Enviar convite ao endereço informado?":"Enviar convite de homologação ao endereço informado?")))return;
 const epoch=++inviteEpoch,button=$("invite-submit"),status=$("invite-status");
 button.disabled=true;ltext(status,"Validando autorização...");
 try{
  const {data:live,error:sessionError}=await client.rpc("lcm_admin_session_valid");
  if(epoch!==inviteEpoch||!isAdmin())return;
  if(sessionError||live!==true){ltext(status,"Sessão administrativa não autorizada. Entre novamente.");return;}
  const {data:{session},error}=await client.auth.getSession();
  if(epoch!==inviteEpoch||!isAdmin())return;
  if(error||!session?.access_token){ltext(status,"Sessão administrativa indisponível. Entre novamente.");return;}
  const response=await fetch(LCM_DEV_AUTH.url+"/functions/v1/lcm-invite",{method:"POST",headers:{Authorization:"Bearer "+session.access_token,apikey:LCM_DEV_AUTH.publishableKey,"Content-Type":"application/json"},body:JSON.stringify(input),redirect:"error",cache:"no-store"});
  const result=await response.json();
  if(epoch!==inviteEpoch||!isAdmin())return;
  if(response.status===201&&result.code==="invitation_created"){$("invite-form").reset();ltext(status,"Convite enviado e perfil cadastrado.");await loadProfiles();return;}
  const messages={invite_recipient_not_allowed:"Destinatário não autorizado para esta homologação.",administrator_mfa_required:"Sessão administrativa não autorizada. Entre novamente.",invite_rate_limited:"Limite temporário de convites atingido.",invalid_fields:"Verifique os campos.",invites_disabled:"Convites desabilitados.",invitation_requires_reconciliation:"Operação exige conferência administrativa. Não repita o envio."};
  ltext(status,messages[result.code]||"Envio não confirmado. Consulte a auditoria antes de repetir.");
 }catch{if(epoch===inviteEpoch&&isAdmin())ltext(status,"Envio não confirmado. Consulte a auditoria antes de repetir.");}
 finally{if(epoch===inviteEpoch&&isAdmin())button.disabled=false;}
};
const isAdmin=()=>controller.state.phase==="authorized"&&controller.state.profile?.role==="administrator";
const profileLabels={researcher:"Pesquisador",coordinator:"Coordenador"};
async function loadProfiles(){
 if(!isAdmin())return;
 const epoch=++profilesEpoch,list=$("profiles-list"),status=$("profiles-status");
 $("profiles-refresh").disabled=true;list.replaceChildren();ltext(status,"Consultando perfis...");
 try{
  const {data:live,error:sessionError}=await client.rpc("lcm_admin_session_valid");
  if(epoch!==profilesEpoch||!isAdmin())return;
  if(sessionError||live!==true){ltext(status,"Sessão administrativa não autorizada. Entre novamente.");return;}
  const {data,error}=await client.from("lcm_profiles").select("user_id,display_name,role,domain_id,active").in("role",["researcher","coordinator"]).order("display_name").limit(100);
  if(epoch!==profilesEpoch||!isAdmin())return;
  if(error)throw Error("profile query failed");
  ltext(status,data.length?"{{count}} perfil(is) nesta consulta (até 100).":"Nenhum pesquisador ou coordenador cadastrado.",{count:data.length});
  for(const p of data){
   const li=document.createElement("li"),name=document.createElement("strong"),detail=document.createElement("span"),button=document.createElement("button");
   name.textContent=p.display_name;ldynamic(detail,()=>tr(profileLabels[p.role]||"Perfil")+" • "+tr("Domínio")+" "+(p.domain_id??tr("não atribuído"))+" • "+tr(p.active?"Ativo":"Inativo"));
   button.type="button";ltext(button,p.active?"Desativar acesso":"Reativar acesso");button.dataset.deactivate=String(p.active);
   button.onclick=async()=>{
    if(profilesReadOnly||!isAdmin()||epoch!==profilesEpoch)return;
    if(!window.confirm(tr(p.active?"Desativar o acesso de {{name}}?":"Reativar o acesso de {{name}}?",{name:p.display_name})))return;
    button.disabled=true;ltext(status,"Validando alteração...");
    try{
     const {data:changed,error}=await client.rpc("lcm_set_profile_active",{p_subject:p.user_id,p_active:!p.active});
     if(epoch!==profilesEpoch||!isAdmin())return;
     if(error||changed!==true){ltext(status,"Alteração não confirmada. Atualize a lista.");return;}
     await loadProfiles();
    }catch{if(epoch===profilesEpoch)ltext(status,"Não foi possível confirmar a alteração.");}
    finally{if(epoch===profilesEpoch)button.disabled=false;}
   };
   li.append(name,detail);if(!profilesReadOnly)li.append(button);list.append(li);
  }
 }catch{if(epoch===profilesEpoch)ltext(status,"Não foi possível consultar os perfis.");}
 finally{if(epoch===profilesEpoch)$("profiles-refresh").disabled=false;}
}
$("profiles-refresh").onclick=loadProfiles;
$("revalidate").onclick=()=>{if(controller.state.phase==="authorized")controller.resolve();};
$("logout").onclick=()=>controller.logout();
render(controller.state);
})();
