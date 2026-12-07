const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const {spawnSync} = require("node:child_process");
const root = path.resolve(__dirname, "..");
const out = path.join(root, "dist");
const files = require("./public-assets.json");
function walk(dir) { return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{ const p=path.join(dir,e.name); if(e.isDirectory()) return walk(p); assert.ok(e.isFile(),p); return [path.relative(out,p).split(path.sep).join("/")]; }); }
assert.deepEqual(walk(out).sort(), [...files].sort(), "Unexpected or missing distributable files");
for(const file of files) assert.deepEqual(fs.readFileSync(path.join(out,file)),fs.readFileSync(path.join(root,file)),file);
const result=spawnSync(process.execPath,["--test",path.join(root,"tests/core-checks.cjs")],{cwd:out,stdio:"inherit"});
if(result.error) throw result.error;
process.exitCode=result.status ?? 1;
