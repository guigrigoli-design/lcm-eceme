const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const out = path.join(root, "dist");
const files = require("./public-assets.json");
if (!Array.isArray(files) || !files.includes("index.html") || new Set(files).size !== files.length) throw new Error("Invalid public asset manifest");
for (const file of files) {
  if (typeof file !== "string" || !/^(?:index\.html|data_[a-z_]+\.json|[a-z0-9_-]+\.png|js\/(?:app_core|modules\/view_[a-z_]+)\.js)$/.test(file) || file === "data_access.json" || file === "data_projects.json" || file === "js/modules/view_researcher_area.js") throw new Error("Disallowed public asset: " + file);
  const source = path.join(root, file);
  if (!fs.lstatSync(source).isFile() || fs.realpathSync(source) !== path.join(fs.realpathSync(root), file)) throw new Error("Invalid source: " + file);
  if (file.endsWith(".json")) JSON.parse(fs.readFileSync(source, "utf8"));
}
fs.rmSync(out, {recursive:true, force:true});
fs.mkdirSync(out, {recursive:true});
for (const file of files) {
  const dest = path.join(out, file);
  fs.mkdirSync(path.dirname(dest), {recursive:true});
  fs.copyFileSync(path.join(root, file), dest);
}
console.log("Prepared " + files.length + " public assets in dist/");
