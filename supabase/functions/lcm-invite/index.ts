import {createClient} from "npm:@supabase/supabase-js@2.120.0";
import {createInviteHandler} from "./handler.mjs";
const url=Deno.env.get("SUPABASE_URL")||"";
const anon=Deno.env.get("SUPABASE_ANON_KEY")||"";
const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
// Disabled unless trusted server configuration explicitly specifies the approved test origin.
const origin=Deno.env.get("LCM_AUTH_ORIGIN")||"";
const enabled=Deno.env.get("LCM_INVITES_ENABLED")==="true";
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
if(!enabled||!url||!anon||!service||!origin){
 Deno.serve(()=>new Response(JSON.stringify({code:"invites_disabled"}),{status:503,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}}));
}else{
 const trusted=new URL(origin);
 if(trusted.origin!==origin||!(trusted.protocol==="https:"||(trusted.protocol==="http:"&&["localhost","127.0.0.1"].includes(trusted.hostname))))throw Error("Invalid trusted origin");
 const privileged=createClient(url,service,opts);
 const authorize=async(token:string)=>{
  const client=createClient(url,anon,{...opts,global:{headers:{Authorization:"Bearer "+token}}});
  const {data:u,error:ue}=await client.auth.getUser(token);
  if(ue||!u.user)return null;
  const {data, error}=await client.rpc("lcm_access_context");
  if(error)throw Error("Authorization unavailable");
  const p=Array.isArray(data)&&data.length===1?data[0]:null;
  if(!p||p.user_id!==u.user.id||p.role!=="administrator"||p.access_granted!==true||p.mfa_required!==false)return null;
  // AAL2 is enforced by the database's validated JWT context, not user-supplied claims.
  return {id:u.user.id,role:p.role,accessGranted:true,aal:"aal2"};
 };
 const handler=createInviteHandler({
  origin,authorize,
  invite:async(email:string)=>{const {data,error}=await privileged.auth.admin.inviteUserByEmail(email,{redirectTo:origin+"/auth-dev.html"});if(error)throw Error("Invite rejected");return data.user;},
  createProfile:async(profile:Record<string,unknown>)=>{const {error}=await privileged.from("lcm_profiles").insert(profile);if(error)throw Error("Profile insert rejected");}
 });
 Deno.serve(handler);
}
