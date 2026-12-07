(function(){
"use strict";
const $=id=>document.getElementById(id);
const show=(id,yes)=>{$(id).hidden=!yes;};
let inviteEpoch=0;
function render(s){
 const isAdmin=s.phase==="authorized"&&s.profile?.role==="administrator";
 show("admin-invite",isAdmin);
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
let setupPending=setupLink;
client.auth.onAuthStateChange((event,session)=>{
 if(event==="SIGNED_OUT"){setupPending=false;controller.signedOut();}
 else if(event==="PASSWORD_RECOVERY"){setupPending=true;controller.passwordSetup();}
 else if(event==="INITIAL_SESSION"&&session){setTimeout(()=>setupPending?controller.passwordSetup():controller.resolve(),0);}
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
$("logout").onclick=()=>controller.logout();
render(controller.state);
})();
