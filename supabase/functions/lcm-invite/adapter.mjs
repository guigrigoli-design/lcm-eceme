// Shared server adapter: used by the Edge Function and isolated real integration tests.
export function createInviteAdapters({createClient,url,publicKey,serviceKey,origin,onInvited=()=>{}}){
 const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
 const privileged=createClient(url,serviceKey,opts);
 return {
  authorize:async token=>{
   const client=createClient(url,publicKey,{...opts,global:{headers:{Authorization:"Bearer "+token}}});
   const {data:u,error:ue}=await client.auth.getUser(token);
   if(ue||!u.user)return null;
   // Use only claims verified by Auth; never accept a session identifier from request JSON.
   const {data:verified,error:claimsError}=await client.auth.getClaims(token);
   const claims=verified?.claims;
   if(claimsError||claims?.sub!==u.user.id||claims?.role!=="authenticated"||claims?.aal!=="aal2"||typeof claims.session_id!=="string"||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(claims.session_id))return null;
   const {data,error}=await client.rpc("lcm_access_context");
   if(error)throw Error("Authorization unavailable");
   const p=Array.isArray(data)&&data.length===1?data[0]:null;
   if(!p||p.user_id!==u.user.id||p.role!=="administrator"||p.access_granted!==true||p.mfa_required!==false)return null;
   const {data:live,error:sessionError}=await client.rpc("lcm_admin_session_valid");
   if(sessionError)throw Error("Session verification unavailable");
   if(live!==true)return null;
   return {id:u.user.id,sessionId:claims.session_id,role:p.role,accessGranted:true,aal:"aal2"};
  },
  invite:async email=>{
   const {data,error}=await privileged.auth.admin.inviteUserByEmail(email,{redirectTo:origin+"/auth-dev.html"});
   if(error||!data.user)throw Error("Invite rejected");
   onInvited(data.user.id);
   return data.user;
  },
  reserve:async (actor,session)=>{
   const {data,error}=await privileged.rpc("lcm_reserve_invite_v2",{p_actor:actor,p_session:session});
   if(error)throw Error("Reservation rejected");
   return data;
  },
  createProfile:async(profile,actor,attempt,session)=>{
   const {error}=await privileged.rpc("lcm_complete_invite_v2",{p_attempt:attempt,p_actor:actor,p_session:session,p_subject:profile.user_id,p_name:profile.display_name,p_role:profile.role,p_domain:profile.domain_id});
   if(error)throw Error("Profile insert rejected");
  },
  markFailed:async(attempt,actor,subject,status)=>{
   const {error}=await privileged.rpc("lcm_fail_invite",{p_attempt:attempt,p_actor:actor,p_subject:subject,p_status:status});
   if(error)throw Error("Audit update rejected");
  }
 };
}
