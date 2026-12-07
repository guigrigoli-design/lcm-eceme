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
for(const p of [...walk("js"),"researcher_area.js"].filter(p=>p.endsWith(".js")))test("syntax "+p,()=>new vm.Script(read(p),{filename:p}));
test("HTML references existing scripts",()=>{assert.ok(scripts.length);for(const p of scripts)assert.ok(fs.existsSync(p),p);});
for(const [k,p] of endpoints)test("JSON "+p,()=>{let d;try{d=JSON.parse(read(p));}catch{throw Error("Invalid JSON: "+p);}assert.ok(d&&typeof d==="object");});
test("domain referential integrity",()=>{const d=data(),ids=new Set(d.domains_info.map(x=>x.id));assert.equal(ids.size,d.domains_info.length);for(const r of d.researchers)assert.ok(ids.has(r.domain_id));});
test("local media references",()=>{const d=data();for(const x of [...d.researchers,...d.coordinators,...d.emeriti,...d.ic.coords,...d.ic.students,...d.domains_info,...d.news]){let p=x.photo||x.image;if(!p||/^https?:/.test(p))continue;p=p.split(/[?#]/)[0].replace(/^\.\//,"");if(d.emeriti.includes(x))p=p.split("/").pop();assert.ok(fs.existsSync(p),p);}});
test("all public views in three languages",()=>{const a=app();a.data=data();a.loading=false;for(const lang of ["pt","en","es"]){a.lang=lang;for(const v of Object.keys(a.menuLabels[lang])){a.view=v;assert.ok(a.renderCurrentView().trim(),lang+"/"+v);}}});
test("language switching",()=>{const a=app();a.view="domains";a.setLang("en");assert.equal(a.lang,"en");assert.equal(a.view,"domains");});
test("synthetic login, invalid password and logout",()=>{const a=app();a.data.access=[{email:"test@example.invalid",pass:"test-only"}];a.loginEmail="test@example.invalid";a.loginPass="wrong";a.handleLogin();assert.equal(a.isLoggedIn,false);a.loginEmail=" TEST@example.invalid ";a.loginPass="test-only";a.handleLogin();assert.equal(a.isLoggedIn,true);assert.equal(a.currentUser,"test@example.invalid");a.logout();assert.equal(a.isLoggedIn,false);assert.equal(a.currentUser,null);assert.equal(a.view,"home");});
test("anonymous panel not rendered",()=>{const a=app();a.loading=false;a.view="researcher_area";assert.equal(a.renderCurrentView(),"");});
test("project, CRediT, manifest, migration, reload and delete",()=>{const s={},a=app(s);a.currentUser="owner@example.invalid";a.isLoggedIn=true;a.researcherSubView="futuro";a.newProj.title="Synthetic project";a.toggleNeedsCredit("Metodologia");a.confirmPublish();assert.equal(a.projects.length,1);const p=a.projects[0];assert.ok(p.needsCredit.includes("Metodologia"));a.currentUser="collaborator@example.invalid";a.selectedProject=p.id;a.toggleRole("Metodologia");a.toggleRole("Software");a.manifestForm.text="Synthetic contribution";a.submitManifest();assert.equal(p.manifests.length,1);assert.equal(p.manifests[0].roles.length,2);a.currentUser="owner@example.invalid";a.migrateToOngoing(p.id);assert.equal(p.status,"andamento");const b=app(s);b.loadPersistence();assert.equal(b.projects.length,1);assert.equal(b.projects[0].manifests.length,1);b.currentUser="collaborator@example.invalid";b.deleteManifest(p.id,p.manifests[0].id);assert.equal(b.projects[0].manifests.length,0);b.currentUser="owner@example.invalid";b.deleteProject(p.id);assert.equal(b.projects.length,0);});
test("14 unique CRediT roles",()=>assert.equal(new Set(app().creditOptions).size,14));
