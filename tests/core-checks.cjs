const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const {test} = require("node:test");
const read = p => fs.readFileSync(p,"utf8");
const walk = d => fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
const scripts = [...read("index.html").matchAll(/<script[^>]*src=["']([^"']+)["']/g)].map(x=>x[1]).filter(x=>!/^https?:/.test(x));
const endpoints = [...read("js/app_core.js").matchAll(/\['([^']+)',\s*'(data_[^']+\.json)'\]/g)].map(m=>[m[1],m[2]]);
const data = () => Object.fromEntries(endpoints.filter(([k])=>k!=="access").map(([k,p])=>[k,JSON.parse(read(p))]));
function app(store={},alerts=[]){
 const ctx=vm.createContext({localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v},alert:x=>alerts.push(x),confirm:()=>true,setTimeout:fn=>fn()});
 for(const s of scripts)vm.runInContext(read(s),ctx,{filename:s});
 return vm.runInContext("lcmApp()",ctx);
}
for(const p of walk("js").filter(p=>p.endsWith(".js")))test("syntax "+p,()=>new vm.Script(read(p),{filename:p}));
test("HTML references existing scripts",()=>{assert.ok(scripts.length);for(const p of scripts)assert.ok(fs.existsSync(p),p);});
for(const [k,p] of endpoints)test("JSON "+p,()=>{let d;try{d=JSON.parse(read(p));}catch{throw Error("Invalid JSON: "+p);}assert.ok(d&&typeof d==="object");});
test("domain referential integrity",()=>{const d=data(),ids=new Set(d.domains_info.map(x=>x.id));assert.equal(ids.size,d.domains_info.length);for(const r of d.researchers)assert.ok(ids.has(r.domain_id));});
test("local media references",()=>{const d=data();for(const x of [...d.researchers,...d.coordinators,...d.emeriti,...d.ic.coords,...d.ic.students,...d.domains_info,...d.news]){let p=x.photo||x.image;if(!p||/^https?:/.test(p))continue;p=p.split(/[?#]/)[0].replace(/^\.\//,"");if(d.emeriti.includes(x))p=p.split("/").pop();assert.ok(fs.existsSync(p),p);}});
test("all public views in three languages",()=>{const a=app();a.data=data();a.loading=false;for(const lang of ["pt","en","es"]){a.lang=lang;for(const v of Object.keys(a.menuLabels[lang])){a.view=v;assert.ok(a.renderCurrentView().trim(),lang+"/"+v);}}});
test("language switching",()=>{const a=app();a.view="domains";a.setLang("en");assert.equal(a.lang,"en");assert.equal(a.view,"domains");});
test("legacy authentication unavailable even with synthetic credentials",()=>{const a=app();a.data.access=[{email:"test@example.invalid",pass:"test-only"}];a.loginEmail="test@example.invalid";a.loginPass="test-only";a.handleLogin();assert.equal(a.isLoggedIn,false);assert.equal(a.currentUser,null);assert.equal(a.loginPass,"");assert.equal(a.view,"researcher_login");});
test("restricted route always shows maintenance notice",()=>{const a=app();a.loading=false;a.view="researcher_area";a.isLoggedIn=true;assert.ok(a.renderCurrentView().includes("Acesso temporariamente suspenso"));assert.ok(!a.renderCurrentView().includes("Painel Acadêmico LCM"));});
test("legacy storage preserved without read or write",async()=>{const s={lcm_academic_hub:"synthetic preserved data"},a=app(s);a.loadAllModules=async()=>{};await a.init();assert.equal(s.lcm_academic_hub,"synthetic preserved data");assert.equal(a.projects.length,0);assert.equal(typeof a.confirmPublish,"undefined");assert.equal(typeof a.savePersistence,"undefined");});
test("legacy files removed from distributable tree",()=>{for(const p of ["data_access.json","js/main.js","js/views.js","js/researcher_area.js","researcher_area.js","js/modules/view_researcher_area.js"])assert.equal(fs.existsSync(p),false,p);assert.ok(!read("js/app_core.js").includes("data_access.json"));assert.ok(!read("js/app_core.js").includes("localStorage"));});
test("14 unique CRediT roles",()=>assert.equal(new Set(app().creditOptions).size,14));
