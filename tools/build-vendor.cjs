// Reproducible, local static assets from npm ci and the committed lockfile.
const fs=require("node:fs"),path=require("node:path"),{spawnSync}=require("node:child_process"),crypto=require("node:crypto");
const root=path.resolve(__dirname,"..");process.chdir(root);
const dest=path.join(root,"vendor");fs.rmSync(dest,{recursive:true,force:true});fs.mkdirSync(dest,{recursive:true});
const copy=(src,out)=>{const target=path.join(dest,out);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(src,target);};
const copyTree=(src,out)=>{fs.mkdirSync(path.join(dest,out),{recursive:true});fs.cpSync(src,path.join(dest,out),{recursive:true});};
const packages={"alpinejs":"3.13.3","@supabase/supabase-js":"2.120.0","@fortawesome/fontawesome-free":"6.4.2","tailwindcss":"3.4.17"};
for(const [name,version] of Object.entries(packages)){
 const dir=path.join("node_modules",name),p=JSON.parse(fs.readFileSync(path.join(dir,"package.json"),"utf8"));if(p.version!==version)throw Error("Unexpected dependency version: "+name);
 for(const f of fs.readdirSync(dir).filter(x=>/^(LICENSE|LICENCE|NOTICE|COPYING)(\.|$)/i.test(x)))if(fs.statSync(path.join(dir,f)).isFile())copy(path.join(dir,f),"licenses/"+name.replace(/[@/]/g,"_")+"-"+f);
}
const r=spawnSync(process.execPath,["node_modules/tailwindcss/lib/cli.js","-i","tools/tailwind-input.css","-o","vendor/tailwind.min.css","--content","./index.html,./js/app_core.js,./js/modules/view_*.js","--minify"],{stdio:"inherit"});if(r.status!==0)throw Error("Tailwind compilation failed");
copy("node_modules/alpinejs/dist/cdn.min.js","alpine.min.js");
copy("node_modules/@supabase/supabase-js/dist/umd/supabase.js","supabase.js");
copy("node_modules/@fortawesome/fontawesome-free/css/all.min.css","fontawesome/css/all.min.css");
copyTree("node_modules/@fortawesome/fontawesome-free/webfonts","fontawesome/webfonts");
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
const hashes=Object.fromEntries(walk(dest).sort().map(f=>[path.relative(dest,f).split(path.sep).join("/"),crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex")]));
fs.writeFileSync(path.join(dest,"manifest.json"),JSON.stringify({packages,sha256:hashes},null,2)+"\n");
console.log("LCM_VENDOR_BUILD_PASS "+Object.keys(hashes).length);
