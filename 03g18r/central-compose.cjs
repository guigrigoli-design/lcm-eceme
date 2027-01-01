"use strict";
const assert=require("node:assert/strict");
function once(s,a,b){assert.equal(s.split(a).length,2,"OBSERVER_CENTRAL_ANCHOR_CHANGED");return s.replace(a,b);}
function page(html){
 assert(!html.includes('id="observer-read-only-panel"')&&!html.includes("observer-browser.js"),"ALREADY_COMPOSED");
 html=once(html,'<div id="publication-panel"></div>','<div id="publication-panel"></div><div id="observer-read-only-panel" hidden inert></div>');
 return once(html,'<script src="lcm-admin/institutional-mount.js"></script>','<script src="lcm-admin/observer-browser.js"></script><script src="lcm-admin/institutional-mount.js"></script>');
}
function mount(source){
 source=once(source,"let ui=null,closed=false;","let ui=null,observer=null,closed=false;\n  const observerPanel=section.querySelector('#observer-read-only-panel');");
 source=once(source,"ui?.invalidate();","if(observerPanel){observerPanel.hidden=true;observerPanel.inert=true;}observer?.invalidate();ui?.invalidate();");
 source=once(source,'  section.dataset.mounted="true";','  // Share the existing institutional bridge; no second client or credential store.\n  if(observerPanel&&localProposalMode===true&&location.origin==="https://lcm-eceme-dev.guigrigoli.workers.dev"&&globalThis.LCM_DEV_AUTH?.environment==="development"&&LCM_DEV_AUTH.url==="https://myfgimscxvczmkhxunij.supabase.co"&&LCM_DEV_AUTH.invitesEnabled===false&&LCM_DEV_AUTH.profileWritesEnabled===false){\n   try{observer=LCMDevObserverBrowser.mount({panel:observerPanel,sessionProvider:bridge});}catch{observerPanel.replaceChildren();observerPanel.hidden=true;observerPanel.inert=true;}\n  }\n  section.dataset.mounted="true";');
 return once(source,"section.hidden=false;section.inert=false;","section.hidden=false;section.inert=false;if(observerPanel){observerPanel.hidden=!observer;observerPanel.inert=!observer;}");
}
module.exports={page,mount};
