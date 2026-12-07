import {createClient} from "npm:@supabase/supabase-js@2.120.0";
import {createInviteHandler} from "./handler.mjs";
import {createInviteAdapters} from "./adapter.mjs";
const url=Deno.env.get("SUPABASE_URL")||"";
const publicKey=Deno.env.get("SUPABASE_ANON_KEY")||"";
const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const origin=Deno.env.get("LCM_AUTH_ORIGIN")||"";
const enabled=Deno.env.get("LCM_INVITES_ENABLED")==="true";
if(!enabled||!url||!publicKey||!serviceKey||!origin){
 Deno.serve(()=>new Response(JSON.stringify({code:"invites_disabled"}),{status:503,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}}));
}else{
 const trusted=new URL(origin);
 if(trusted.origin!==origin||!(trusted.protocol==="https:"||(trusted.protocol==="http:"&&["localhost","127.0.0.1"].includes(trusted.hostname))))throw Error("Invalid trusted origin");
 Deno.serve(createInviteHandler({origin,...createInviteAdapters({createClient,url,publicKey,serviceKey,origin})}));
}
