const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const out = path.join(root, "dist");
const files = require("./public-assets.json");
const {validate,localImage}=require('../js/content-safety.js');
const buckets={domains:'domains_info'};
if (!Array.isArray(files) || !files.includes("index.html") || new Set(files).size !== files.length) throw new Error("Invalid public asset manifest");
for (const file of files) {
  if (typeof file !== "string" || !/^(?:index\.html|data_[a-z_]+\.json|[a-z0-9_-]+\.png|js\/(?:app_core|content-safety|modules\/view_[a-z_]+)\.js)$/.test(file) || file === "data_access.json" || file === "data_projects.json" || file === "js/modules/view_researcher_area.js") throw new Error("Disallowed public asset: " + file);
  const source = path.join(root, file);
  if (!fs.lstatSync(source).isFile() || fs.realpathSync(source) !== path.join(fs.realpathSync(root), file)) throw new Error("Invalid source: " + file);
  if (file.endsWith(".json")) {
    const data=JSON.parse(fs.readFileSync(source,"utf8")),name=file.slice(5,-5);
    if(!validate(buckets[name]||name,data))throw Error("Invalid public data: "+file);
    const verifyMedia=v=>{if(Array.isArray(v))v.forEach(verifyMedia);else if(v&&typeof v==="object")for(const [k,x] of Object.entries(v)){if(k==="photo"||k==="image"){const media=localImage(x);if(media&&!files.includes(media.split("?")[0]))throw Error("Unlisted media: "+file);}else verifyMedia(x);}};
    verifyMedia(data);
  }
}
fs.rmSync(out, {recursive:true, force:true});
fs.mkdirSync(out, {recursive:true});
for (const file of files) {
  const dest = path.join(out, file);
  fs.mkdirSync(path.dirname(dest), {recursive:true});
  fs.copyFileSync(path.join(root, file), dest);
}
console.log("Prepared " + files.length + " public assets in dist/");
