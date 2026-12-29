"use strict";
// Trusted Worker binding adapter. Off by default; invalid settings never enable review.
const {createCanonicalReader,REVISION,fineGrainedToken}=require("./publication-canonical-reader.cjs");
const {createPublicationService}=require("./publication-service.cjs");
const AUTH="https://myfgimscxvczmkhxunij.supabase.co";
const ENABLE="explicit-dev-review-only-v1";
const hex=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
function runtimeFactory({mode,secret,draftSecret,readToken,authOrigin,publishableKey,request,now}={}){
 if(mode!==ENABLE||authOrigin!==AUTH||!hex(secret)||!hex(draftSecret)||!fineGrainedToken(readToken)||secret===draftSecret||!/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(publishableKey||"")||typeof request!=="function"||typeof now!=="function")return undefined;
 const canonical=createCanonicalReader({request,readToken,embedded:require("./publication-canonical-reader-pins.cjs")});
 return deps=>createPublicationService({...deps,mode:"dev-publication-candidate",authOrigin,publishableKey,secret,request,now,canonicalRevision:REVISION,readHead:canonical.readHead,readCanonicalSnapshot:canonical.readCanonicalSnapshot});
}
module.exports={runtimeFactory,ENABLE};
