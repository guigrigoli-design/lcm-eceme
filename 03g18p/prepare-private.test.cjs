"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),{createHash}=require("node:crypto");
const {checked,prepare}=require("./prepare-private.cjs");
const hash=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
function temp(t){const p=fs.mkdtempSync(path.join(os.tmpdir(),"lcm-18p-integrity-"));t.after(()=>fs.rmSync(p,{recursive:true,force:true}));return p;}
test("exact blob accepted",t=>{const p=temp(t),b=Buffer.from("fixture\n");fs.writeFileSync(path.join(p,"valid.cjs"),b);assert.deepEqual(checked(p,"valid.cjs",hash(b)),b);});
test("modified blob denied",t=>{const p=temp(t),b=Buffer.from("fixture\n");fs.writeFileSync(path.join(p,"changed.cjs"),b);assert.throws(()=>checked(p,"changed.cjs","0".repeat(40)),/SOURCE_BLOB_MISMATCH/);});
test("file symlink denied",t=>{const p=temp(t),b=Buffer.from("fixture\n");fs.writeFileSync(path.join(p,"actual.cjs"),b);fs.symlinkSync(path.join(p,"actual.cjs"),path.join(p,"link.cjs"));assert.throws(()=>checked(p,"link.cjs",hash(b)),/SYMLINK_SOURCE_DENIED/);});
test("directory symlink denied",t=>{const p=temp(t);fs.mkdirSync(path.join(p,"real"));const b=Buffer.from("fixture\n");fs.writeFileSync(path.join(p,"real","a.cjs"),b);fs.symlinkSync(path.join(p,"real"),path.join(p,"link"));assert.throws(()=>checked(p,"link/a.cjs",hash(b)),/SYMLINK_SOURCE_DENIED/);});
test("path traversal denied",t=>{const p=temp(t);assert.throws(()=>checked(p,"../a.cjs","0".repeat(40)),/UNSAFE_SOURCE_PATH/);});
test("incomplete private composition refused",t=>{const p=temp(t);assert.throws(()=>prepare({publicRoot:p,runtimeRoot:p}));});
