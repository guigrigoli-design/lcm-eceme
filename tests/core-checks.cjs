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
 const ctx=vm.createContext({URL,localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v},alert:x=>alerts.push(x),confirm:()=>true,setTimeout:fn=>fn()});
 vm.runInContext("globalThis.window=globalThis;window.scrollTo=()=>{};",ctx);
 for(const s of scripts.filter(s=>!s.startsWith("vendor/")))vm.runInContext(read(s),ctx,{filename:s});
 return vm.runInContext("lcmApp()",ctx);
}
for(const p of [...walk("js"),"researcher_area.js"].filter(p=>p.endsWith(".js")))test("syntax "+p,()=>new vm.Script(read(p),{filename:p}));
test("HTML references existing scripts",()=>{assert.ok(scripts.length);for(const p of scripts)assert.ok(fs.existsSync(p),p);});
for(const [k,p] of endpoints)test("JSON "+p,()=>{let d;try{d=JSON.parse(read(p));}catch{throw Error("Invalid JSON: "+p);}assert.ok(d&&typeof d==="object");});
test("domain referential integrity",()=>{const d=data(),ids=new Set(d.domains_info.map(x=>x.id));assert.equal(ids.size,d.domains_info.length);for(const r of d.researchers)assert.ok(ids.has(r.domain_id));});
test("local media references",()=>{const d=data();for(const x of [...d.researchers,...d.coordinators,...d.emeriti,...d.ic.coords,...d.ic.students,...d.domains_info,...d.news]){let p=x.photo||x.image;if(!p||/^https?:/.test(p))continue;p=p.split(/[?#]/)[0].replace(/^\.\//,"");if(d.emeriti.includes(x))p=p.split("/").pop();assert.ok(fs.existsSync(p),p);}});
test("all public views in three languages",()=>{const a=app();a.data=data();a.loading=false;for(const lang of ["pt","en","es"]){a.lang=lang;for(const v of Object.keys(a.menuLabels[lang])){a.view=v;assert.ok(a.renderCurrentView().trim(),lang+"/"+v);}}});
test("language switching",()=>{const a=app();a.view="domains";a.setLang("en");assert.equal(a.lang,"en");assert.equal(a.view,"domains");});
test("legacy login removed and unavailable SDK fails closed",async()=>{const a=app();a.loginEmail="test@example.invalid";a.loginPass="test-only";await a.handleLogin();assert.equal(a.isLoggedIn,false);assert.equal(a.authState.phase,"unavailable");assert.ok(!read("js/app_core.js").includes("data_access.json"));assert.equal(fs.existsSync("data_access.json"),false);await a.logout();assert.equal(a.currentUser,null);assert.equal(a.view,"home");});
test("anonymous panel not rendered",()=>{const a=app();a.loading=false;a.view="researcher_area";assert.equal(a.renderCurrentView(),"");});
test("project, CRediT, manifest, migration, reload and delete",()=>{const s={},a=app(s);a.currentUser="owner";a.isLoggedIn=true;a.researcherSubView="futuro";a.newProj.title="Synthetic project";a.toggleNeedsCredit("Metodologia");a.confirmPublish();assert.equal(a.projects.length,1);const p=a.projects[0];assert.ok(p.needsCredit.includes("Metodologia"));a.selectedProject=p.id;a.toggleRole("Metodologia");a.toggleRole("Software");a.manifestForm.text="Synthetic contribution";a.submitManifest();assert.equal(p.manifests.length,1);assert.equal(p.manifests[0].roles.length,2);a.migrateToOngoing(p.id);assert.equal(p.status,"andamento");const b=app(s);b.isLoggedIn=true;b.currentUser="owner";b.loadPersistence();assert.equal(b.projects.length,1);assert.equal(b.projects[0].manifests.length,1);b.deleteManifest(p.id,p.manifests[0].id);assert.equal(b.projects[0].manifests.length,0);b.deleteProject(p.id);assert.equal(b.projects.length,0);});
test("14 unique CRediT roles",()=>assert.equal(new Set(app().creditOptions).size,14));

test("academic XSS payload is displayed as text, not executable markup",()=>{
 const a=app();a.isLoggedIn=true;a.currentUser="owner@example.invalid";a.loading=false;a.view="researcher_area";
 const payload='<img src=x onerror="alert(1)"><script>alert(2)</script>';
 a.newProj.title=payload;a.newProj.description=payload;a.confirmPublish();
 a.selectedProject=a.projects[0].id;a.toggleRole("Software");a.manifestForm.text=payload;a.submitManifest();
 const html=a.renderCurrentView();assert.ok(html.includes("&lt;img"));assert.ok(!html.includes("<script>alert(2)</script>"));assert.ok(!html.includes('<img src=x onerror='));
});
test("local academic methods require session and ownership",()=>{
 const a=app();a.newProj.title="Denied";a.confirmPublish();assert.equal(a.projects.length,0);
 a.isLoggedIn=true;a.currentUser="owner@example.invalid";a.researcherSubView="futuro";a.newProj.title="Owned";a.confirmPublish();const p=a.projects[0];
 a.currentUser="other@example.invalid";a.deleteProject(p.id);a.migrateToOngoing(p.id);assert.equal(a.projects.length,1);assert.equal(p.status,"futuro");
 a.selectedProject=p.id;a.toggleRole("Software");a.submitManifest();assert.equal(p.manifests.length,1);
 a.currentUser="owner@example.invalid";a.deleteManifest(p.id,p.manifests[0].id);assert.equal(p.manifests.length,1);
 a.logout();a.deleteProject(p.id);assert.equal(a.projects.length,0);
});
test("invalid domains, role lists and oversized text rejected",()=>{
 const a=app();a.isLoggedIn=true;a.currentUser="synthetic@example.invalid";a.newProj.title="Valid";a.newProj.domainId="4";a.confirmPublish();assert.equal(a.projects.length,0);
 a.newProj.domainId=1;a.newProj.needsCredit=["invalid"];a.confirmPublish();assert.equal(a.projects.length,0);
 a.newProj.needsCredit=[];a.newProj.title="x".repeat(301);a.confirmPublish();assert.equal(a.projects.length,0);
 a.toggleRole("invalid");assert.equal(a.manifestForm.selectedRoles.length,0);
});
test("corrupt local storage fails closed and expression-injection IDs are excluded",()=>{
 const a=app({"lcm_academic_hub_v2:owner":"not json"});a.isLoggedIn=true;a.currentUser="owner";a.loadPersistence();assert.equal(a.projects.length,0);
 const b=app({"lcm_academic_hub_v2:owner":JSON.stringify([{id:"1);alert(1);//",title:"Bad",author:"test",description:"",domainId:1,status:"andamento",needsCredit:[],manifests:[]}])});b.isLoggedIn=true;b.currentUser="owner";b.loadPersistence();assert.equal(b.projects.length,0);
});

test("public content encodes unsafe text and preserves permitted intro breaks",()=>{
 const a=app();a.loading=false;a.view="home";a.data.intro={pt:'Hello<br><img src=x onerror=alert(1)>'};a.data.news=[{image:'x" onerror="alert(1)',title:{pt:'<script>alert(1)</script>'},desc:{pt:'<b>Unsafe</b>'}}];
 const html=a.renderCurrentView();assert.ok(html.includes("Hello<br>&lt;img"));assert.ok(html.includes("&lt;script&gt;"));assert.ok(!html.includes('src="x" onerror='));
});
test("public publication links deny unsafe schemes and encode URL attributes",()=>{
 const a=app();a.loading=false;a.view="publications";a.data.publications=[{year:2025,title:'Unsafe <img src=x>',link:'javascript:alert(1)'},{year:2025,title:"Safe",link:"https://example.org/article?a=1&b=2"},{year:2025,title:"Malformed",link:'https://example.org/" onmouseover="alert(1)'}];
 const html=a.renderCurrentView();assert.ok(!html.includes('href="javascript:'));assert.ok(html.includes('href="https://example.org/article?a=1&amp;b=2"'));assert.equal((html.match(/aria-disabled="true"/g)||[]).length,2);assert.ok(!html.includes("<img src=x>"));
});
test("public document list preserves explicit file_link and rejects path traversal",()=>{
 const a=app();a.loading=false;a.view="theses";a.data.theses=[{year:2025,title:"Remote",file_link:"https://example.org/a.pdf"},{year:2025,title:"Local",file_link:"local.pdf"},{year:2025,title:"Blocked",file_link:"../private.pdf"}];
 const html=a.renderCurrentView();assert.ok(html.includes('href="https://example.org/a.pdf"'));assert.ok(html.includes('href="./local.pdf"'));assert.ok(!html.includes('href="../private.pdf"'));
});

test("legacy records preserved and local accounts separated",()=>{const s={lcm_academic_hub:"legacy data retained"},a=app(s);a.applyPortalAuth({phase:"authorized",profile:{id:"one",name:"One",role:"researcher"}});a.newProj.title="Account one";a.confirmPublish();assert.equal(a.projects.length,1);a.applyPortalAuth({phase:"login"});assert.equal(a.projects.length,0);a.applyPortalAuth({phase:"authorized",profile:{id:"two",name:"Two",role:"researcher"}});assert.equal(a.projects.length,0);assert.equal(s.lcm_academic_hub,"legacy data retained");a.applyPortalAuth({phase:"authorized",profile:{id:"one",name:"One",role:"researcher"}});assert.equal(a.projects.length,1);});

test("integrated administration hidden for ordinary researcher and escaped for administrator",()=>{const a=app();a.loading=false;a.view="admin_area";a.applyPortalAuth({phase:"authorized",profile:{id:"one",name:"Researcher",role:"researcher"}});assert.equal(a.renderCurrentView(),"");a.applyPortalAuth({phase:"authorized",profile:{id:"admin",name:"Admin",role:"administrator"}});a.view="admin_area";a.adminProfiles=[{display_name:"<img src=x>",role:"researcher",active:true,domain_id:1}];assert.ok(a.renderCurrentView().includes("Gerenciar pesquisadores"));assert.ok(a.renderCurrentView().includes("&lt;img"));assert.ok(!a.renderCurrentView().includes("<img src=x>"));a.applyPortalAuth({phase:"login"});assert.equal(a.adminProfiles.length,0);});

test("auxiliary authentication explains separate login and no stale invitation notice",()=>{const html=read("auth-dev.html");assert.ok(html.includes("encerre esta sessão auxiliar"));assert.ok(html.includes("Voltar ao portal"));assert.ok(!html.includes("ainda não está integrado"));assert.ok(!html.includes("serviço ainda não ativado"));});
test("administrative domain choices retain identifiers and full institutional label",()=>{const a=app();a.loading=false;a.applyPortalAuth({phase:"authorized",profile:{id:"admin",name:"Admin",role:"administrator"}});a.view="admin_area";const html=a.renderCurrentView();assert.ok(html.includes('aria-describedby="admin-domain-help"'));assert.ok(html.includes("Ciência, Tecnologia e Inovação"));assert.ok(html.includes('value="1"'));assert.ok(html.includes('value="2"'));assert.ok(html.includes('value="3"'));assert.ok(!html.includes("ainda depende de ativação"));});

test("portal executable dependencies are local and integrity manifest matches",()=>{const crypto=require("node:crypto");for(const html of ["index.html","auth-dev.html"]){assert.ok(!/<script[^>]*src=["']https?:/i.test(read(html)));assert.ok(!/<link[^>]*href=["']https?:/i.test(read(html)));}const m=JSON.parse(read("vendor/manifest.json"));for(const [f,digest] of Object.entries(m.sha256))assert.equal(crypto.createHash("sha256").update(fs.readFileSync("vendor/"+f)).digest("hex"),digest,f);assert.ok(m.sha256["supabase.js"]);assert.ok(m.sha256["alpine.min.js"]);assert.ok(m.sha256["tailwind.min.css"]);assert.ok(m.sha256["fontawesome/css/all.min.css"]);});

test("deployment CSP keeps separate portal and stricter authentication policies",()=>{const s=read("tools/cloudflare-headers.txt");const rules=s.split("\n").filter(l=>l.trim().startsWith("Content-Security-Policy:"));assert.equal(rules.length,4);assert.ok(rules.every(l=>l.includes("object-src 'none'")&&l.includes("frame-ancestors 'none'")&&l.includes("script-src-attr 'none'")));assert.equal(rules.filter(l=>l.includes("'unsafe-eval'")).length,2);assert.ok(rules.every(l=>!l.includes("script-src 'self' 'unsafe-inline'")));});
