"use strict";
const assert=require("node:assert/strict"),{randomUUID,randomBytes,createHmac}=require("node:crypto"),{createClient}=require("@supabase/supabase-js"),{createAuthAdapter,createGithubReader,createLocalReviewService}=require("../tools/content-review/adapters.cjs");
const url=process.env.API_URL||process.env.SUPABASE_URL,pub=process.env.PUBLISHABLE_KEY||process.env.ANON_KEY,service=process.env.SERVICE_ROLE_KEY||process.env.SECRET_KEY;
assert.equal(url,"http://127.0.0.1:54321");assert.ok(pub&&service&&process.env.LCM_REVIEW_LOCAL_TEST==="1");
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}},admin=createClient(url,service,opts),fresh=()=>createClient(url,pub,opts);
const ok=r=>{if(r.error)throw Error("Local Auth operation failed");return r.data;};
function totp(secret){let n=0,b=0;const bytes=[];for(const c of secret.toUpperCase().replace(/=+$/,"")){const v="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c);assert.ok(v>=0);n=(n<<5)|v;b+=5;if(b>=8){b-=8;bytes.push((n>>>b)&255);}}const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const d=createHmac("sha1",Buffer.from(bytes)).update(counter).digest(),i=d[d.length-1]&15;return String((d.readUInt32BE(i)&0x7fffffff)%1000000).padStart(6,"0");}
async function make(role,active=true){const email=role+"-"+randomUUID()+"@example.invalid",password=randomBytes(24).toString("hex")+"aA!1";const {user}=ok(await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{role:"administrator"}}));ok(await admin.from("lcm_profiles").insert({user_id:user.id,display_name:"Synthetic "+role,role,domain_id:role==="administrator"?null:1,active}));const c=fresh(),{session}=ok(await c.auth.signInWithPassword({email,password}));return {c,token:session.access_token,id:user.id};}
async function main(){
 const auth={createClient,url,publicKey:pub},verify=createAuthAdapter(auth),github={token:process.env.GITHUB_TOKEN},reader=createGithubReader(github);
 const a=await make("administrator"),r=await make("researcher"),d=await make("researcher",false),c=await make("coordinator");
 for(const x of [a,r,d,c])assert.equal(await verify(x.token),null);
 const f=ok(await a.c.auth.mfa.enroll({factorType:"totp",friendlyName:"LCM review synthetic"}));
 const m=ok(await a.c.auth.mfa.challengeAndVerify({factorId:f.id,code:totp(f.totp.secret)}));const token=m.access_token;
 const actor=await verify(token);assert.equal(actor?.userId,a.id);assert.equal(actor?.aal,"aal2");
 assert.equal(await verify(a.token),null);const parts=token.split(".");parts[2]=(parts[2][0]==="a"?"b":"a")+parts[2].slice(1);assert.equal(await verify(parts.join(".")),null);
 console.log("PASS real local Auth: AAL1, researcher, coordinator, inactive and tampered JWT denied; AAL2 accepted");
 const snap=await reader.readSnapshot("data_news.json");assert.ok(snap.rows.length&&snap.assets.includes("bemvindo.png"));
 const rows=JSON.parse(JSON.stringify(snap.rows));rows[0].title.pt="Synthetic review only";
 const raw=JSON.stringify({path:"data_news.json",baseSha:snap.sha,content:JSON.stringify(rows)});
 const gate=createLocalReviewService({auth,github}),plan=await gate.prepare({bearer:token,raw});
 assert.equal(plan.kind,"review-plan-only");assert.equal(plan.baseSha,snap.sha);assert.equal(plan.actorId,a.id);assert.equal(plan.changes.length,1);
 console.log("PASS real GitHub read-only snapshot and local authenticated proposal; no repository write");
 ok(await a.c.auth.signOut({scope:"local"}));assert.equal(await verify(token),null);await assert.rejects(gate.prepare({bearer:token,raw}),e=>e.code==="FORBIDDEN");
 console.log("PASS revoked local administrator session denied");
}
main().catch(()=>{console.error("Local content review integration failed");process.exitCode=1;});
