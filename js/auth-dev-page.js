(function(){
"use strict";
const $=id=>document.getElementById(id);
const show=(id,yes)=>{$(id).hidden=!yes;};
let inviteEpoch=0,profilesEpoch=0;
function render(s){
 const isAdmin=s.phase==="authorized"&&s.profile?.role==="administrator";
 show("admin-invite",isAdmin);
 show("admin-profiles",isAdmin);
 if(!isAdmin){profilesEpoch++;$("profiles-list").replaceChildren();$("profiles-status").textContent="";$("profiles-refresh").disabled=false;}
 if(!isAdmin){inviteEpoch++;$("invite-form").reset();$("invite-status").textContent="";$("invite-submit").disabled=false;}
 for(const [id,phase] of [["login","login"],["enroll","enroll"],["challenge","challenge"],["setup","password"],["authorized","authorized"]])show(id,s.phase===phase);
 show("logout",["enroll","challenge","password","authorized"].includes(s.phase));
 $("status").textContent=s.error||s.message||(s.phase==="busy"?"Validando...":"");
 $("secret").textContent=s.secret?"Insira esta chave manualmente no autenticador: "+s.secret:"";
 $("profile").textContent=s.profile?s.profile.name+" — "+s.profile.role:"";
}
if(!window.supabase?.createClient){render({phase:"login",error:"Serviço de autenticação indisponível."});$("login").querySelectorAll("input,button").forEach(e=>e.disabled=true);return;}
const callback=new URLSearchParams(location.hash.slice(1));
const setupLink=["invite","recovery"].includes(callback.get("type"));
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
  $("status").textContent="Link inválido ou conta sem autorização. Solicite novas instruções.";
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
 if(controller.state.phase!=="authorized"||controller.state.profile?.role!=="administrator")return;
 const request=++inviteEpoch,button=$("invite-submit"),status=$("invite-status");
 const body={email:$("invite-email").value.trim(),displayName:$("invite-name").value.trim(),role:$("invite-role").value,domainId:Number($("invite-domain").value)};
 button.disabled=true;status.textContent="Validando autorização e enviando convite...";
 try{
  const {data,error}=await client.functions.invoke("lcm-invite",{body});
  if(request!==inviteEpoch)return;
  if(error||data?.code!=="invitation_created"){status.textContent="Convite não confirmado. Verifique a situação antes de tentar novamente.";return;}
  $("invite-form").reset();status.textContent="Convite registrado.";
 }catch{if(request===inviteEpoch)status.textContent="Convite não confirmado. Verifique a situação antes de tentar novamente.";}
 finally{if(request===inviteEpoch)button.disabled=false;}
};
const isAdmin=()=>controller.state.phase==="authorized"&&controller.state.profile?.role==="administrator";
const profileLabels={researcher:"Pesquisador",coordinator:"Coordenador"};
async function loadProfiles(){
 if(!isAdmin())return;
 const epoch=++profilesEpoch,list=$("profiles-list"),status=$("profiles-status");
 $("profiles-refresh").disabled=true;list.replaceChildren();status.textContent="Consultando perfis...";
 try{
  const {data:live,error:sessionError}=await client.rpc("lcm_admin_session_valid");
  if(epoch!==profilesEpoch||!isAdmin())return;
  if(sessionError||live!==true){status.textContent="Sessão administrativa não autorizada. Entre novamente.";return;}
  const {data,error}=await client.from("lcm_profiles").select("user_id,display_name,role,domain_id,active").in("role",["researcher","coordinator"]).order("display_name").limit(100);
  if(epoch!==profilesEpoch||!isAdmin())return;
  if(error)throw Error("profile query failed");
  status.textContent=data.length?data.length+" perfil(is) nesta consulta (até 100).":"Nenhum pesquisador ou coordenador cadastrado.";
  for(const p of data){
   const li=document.createElement("li"),name=document.createElement("strong"),detail=document.createElement("span"),button=document.createElement("button");
   name.textContent=p.display_name;detail.textContent=(profileLabels[p.role]||"Perfil")+" • Domínio "+(p.domain_id??"não atribuído")+" • "+(p.active?"Ativo":"Inativo");
   button.type="button";button.textContent=p.active?"Desativar acesso":"Reativar acesso";button.dataset.deactivate=String(p.active);
   button.onclick=async()=>{
    if(!isAdmin()||epoch!==profilesEpoch)return;
    if(!window.confirm((p.active?"Desativar":"Reativar")+" o acesso de "+p.display_name+"?"))return;
    button.disabled=true;status.textContent="Validando alteração...";
    try{
     const {data:changed,error}=await client.rpc("lcm_set_profile_active",{p_subject:p.user_id,p_active:!p.active});
     if(epoch!==profilesEpoch||!isAdmin())return;
     if(error||changed!==true){status.textContent="Alteração não confirmada. Atualize a lista.";return;}
     await loadProfiles();
    }catch{if(epoch===profilesEpoch)status.textContent="Não foi possível confirmar a alteração.";}
    finally{if(epoch===profilesEpoch)button.disabled=false;}
   };
   li.append(name,detail,button);list.append(li);
  }
 }catch{if(epoch===profilesEpoch)status.textContent="Não foi possível consultar os perfis.";}
 finally{if(epoch===profilesEpoch)$("profiles-refresh").disabled=false;}
}
$("profiles-refresh").onclick=loadProfiles;
$("logout").onclick=()=>controller.logout();
render(controller.state);
})();
