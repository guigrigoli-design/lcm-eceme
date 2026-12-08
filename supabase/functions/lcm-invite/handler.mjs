// Invitation endpoint: independent of the UI, deny by default.
export function createInviteHandler({origin,authorize,invite,createProfile,reserve,markFailed,allowedRecipient=null}) {
 if(!origin||typeof authorize!=="function"||typeof invite!=="function"||typeof createProfile!=="function"||typeof reserve!=="function"||typeof markFailed!=="function")throw Error("Missing trusted configuration");
 return async function handle(req){
  const cors={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Vary":"Origin","Cache-Control":"no-store","Content-Type":"application/json"};
  const respond=(status,code)=>new Response(JSON.stringify({code}),{status,headers:cors});
  if(req.headers.get("origin")!==origin)return new Response(null,{status:403});
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  if(req.method!=="POST")return respond(405,"method_not_allowed");
  const bearer=req.headers.get("authorization")||"";
  if(!/^Bearer [^\s]+$/i.test(bearer))return respond(401,"unauthenticated");
  let actor;
  try{actor=await authorize(bearer.slice(7));}catch{return respond(503,"authorization_unavailable");}
  if(!actor?.id||!actor.sessionId||actor.role!=="administrator"||actor.accessGranted!==true||actor.aal!=="aal2")return respond(403,"administrator_mfa_required");
  // Limit bytes while consuming the stream, not after buffering an unbounded body.
  const maxBytes=4096;
  const contentType=(req.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
  if(contentType!=="application/json")return respond(415,"unsupported_media_type");
  const length=req.headers.get("content-length");
  if(length!==null){
   if(!/^\d+$/.test(length))return respond(400,"invalid_request");
   if(Number(length)>maxBytes)return respond(413,"request_too_large");
  }
  if(!req.body)return respond(400,"invalid_request");
  let input;
  const reader=req.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
  try{
   let bytes=0,raw="";
   for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    bytes+=value.byteLength;
    if(bytes>maxBytes){
     // Do not wait for the sender to finish transmitting an oversized payload.
     void reader.cancel().catch(()=>{});
     return respond(413,"request_too_large");
    }
    raw+=decoder.decode(value,{stream:true});
   }
   raw+=decoder.decode();
   input=JSON.parse(raw);
  }catch{
   void reader.cancel().catch(()=>{});
   return respond(400,"invalid_request");
  }finally{reader.releaseLock();}
  if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).some(k=>!["email","displayName","role","domainId"].includes(k)))return respond(400,"invalid_request");
  const email=typeof input.email==="string"?input.email.trim().toLowerCase():"",displayName=typeof input.displayName==="string"?input.displayName.trim():"";
  const role=input.role,domainId=input.domainId;
  if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!displayName||displayName.length>160||!["researcher","coordinator"].includes(role)||![1,2,3].includes(domainId))return respond(400,"invalid_fields");
  if(allowedRecipient!==null&&email!==allowedRecipient)return respond(403,"invite_recipient_not_allowed");
  // Recheck before side effects. No browser-supplied actor, redirect, active flag or privilege.
  try{
   const current=await authorize(bearer.slice(7));
   if(!current||current.id!==actor.id||current.sessionId!==actor.sessionId||current.role!=="administrator"||current.aal!=="aal2"||current.accessGranted!==true)return respond(403,"administrator_mfa_required");
  }catch{return respond(503,"authorization_unavailable");}
  let attempt;try{attempt=await reserve(actor.id,actor.sessionId);}catch{return respond(503,"authorization_unavailable");}
  if(!attempt)return respond(429,"invite_rate_limited");
  const fail=async(subject,status)=>{try{await markFailed(attempt,actor.id,subject,status);}catch{/* reservation stays visible for reconciliation */}};
  // Recheck after the database reservation and before the external Auth side effect.
  const stillAuthorized=async()=>{
   const current=await authorize(bearer.slice(7));
   return current?.id===actor.id&&current.sessionId===actor.sessionId&&current.role==="administrator"&&current.aal==="aal2"&&current.accessGranted===true;
  };
  try{if(!await stillAuthorized()){await fail(null,"failed");return respond(403,"administrator_mfa_required");}}
  catch{await fail(null,"failed");return respond(503,"authorization_unavailable");}
  let invited;try{invited=await invite(email);}catch{await fail(null,"failed");return respond(502,"invite_not_completed");}
  if(!invited?.id){await fail(null,"failed");return respond(502,"invite_not_completed");}
  // Email delivery cannot be rolled back. If authorization is lost during delivery,
  // retain the identity without an approved profile and flag the attempt for reconciliation.
  try{if(!await stillAuthorized()){await fail(invited.id,"reconciliation");return respond(503,"invitation_requires_reconciliation");}}
  catch{await fail(invited.id,"reconciliation");return respond(503,"invitation_requires_reconciliation");}
  // Insert only. Never upsert, grant administrator, or delete existing users on failure.
  // If profile insertion fails, invited identity has no approved profile and access remains denied.
  try{await createProfile({user_id:invited.id,display_name:displayName,role,domain_id:domainId,active:true},actor.id,attempt,actor.sessionId);}
  catch{await fail(invited.id,"reconciliation");return respond(503,"invitation_requires_reconciliation");}
  return respond(201,"invitation_created");
 };
}
