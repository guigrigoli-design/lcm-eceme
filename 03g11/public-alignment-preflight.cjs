"use strict";
// Offline candidate only. Reads pinned public Git blobs and emits exactly three
// replacement files. Does not deploy, change Git refs, use credentials or copy
// a private draft/snapshot. A separate release gate is mandatory.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const assert = require("node:assert/strict");
const vm = require("node:vm");

const BASE = "1d04d278528f770bf098d28b4e778600e14f3c6b";
const APPROVED_DEV = "49557aac3534b23d14f2f552bec2f67c8ac8eaf2";
const PUBLIC_ACTIVE_OBSERVED = "92aa2923";
const ADMIN = "https://lcm-eceme-admin-prod.guigrigoli.workers.dev/";
const basePins = Object.freeze({
  "data_intro.json": "1bd1ed7b0a8572f80a4b4aecb50905a3b903cc22",
  "data_news.json": "232d8dcf9978b2290093e2a97a3af857eb9e6fd3",
  "data_events.json": "94554661d28955df71544d034280fcb503fa7593",
  "data_researchers.json": "811ca60d94990cb6dd118d6c1b6b8ced5b73766c",
  "data_coordinators.json": "9e04d0f14a5d5588c6cfe8775063a24d4df86eb5",
  "data_emeriti.json": "f893fb00c0bc3e973f2d0c6ade7a76fd09447551",
  "data_domains.json": "b19817a4c65c4ea8fb3490ca24764c6560458a51",
  "data_publications.json": "86c08a59f6712cf079edae94915d67780f5b7a85",
  "data_theses.json": "2374de46d3ed83d7e0e7b441b5551975c46bc0b6",
  "data_ic.json": "43acb8a9a12255a24aaa32ae7f98b044e9e373b4",
  "index.html": "086bd37b0bf6613acaef3ea9a0289e22e5bbdc3f",
  "js/app_core.js": "6d0a122b5710437be4f946a7bca22c211ce265c9",
  "js/content-safety.js": "6ec05dcfd6bd06e579b8b2e2fa9133f1d6e496aa",
  "js/modules/view_publications.js": "47feeafaad0ca682bd4c94569a8f2d8060e6e7b0"
});
const approvedPins = Object.freeze({
  "data_publications.json": "6125fe2fe2e16b63b16cd2db698960af0cc524ee",
  "js/content-safety.js": "84f1d1a275ba86bc79a9a6464b2c7511b32ae274"
});
const datasets = Object.freeze({intro:"data_intro.json", news:"data_news.json", events:"data_events.json", researchers:"data_researchers.json", coordinators:"data_coordinators.json", emeriti:"data_emeriti.json", domains_info:"data_domains.json", publications:"data_publications.json", theses:"data_theses.json", ic:"data_ic.json"});
const blob = b => crypto.createHash("sha1").update(`blob ${b.length}\0`).update(b).digest("hex");
const sha256 = b => crypto.createHash("sha256").update(b).digest("hex");

function readPinned(root, pins) {
  root = fs.realpathSync(root);
  return Object.fromEntries(Object.entries(pins).map(([name, expected]) => {
    let p = root;
    const parts = name.split("/");
    for (let i = 0; i < parts.length; i++) {
      p = path.join(p, parts[i]);
      const stat = fs.lstatSync(p);
      assert(!stat.isSymbolicLink() && (i === parts.length - 1 ? stat.isFile() : stat.isDirectory()), "UNSAFE_INPUT: " + name);
    }
    const b = fs.readFileSync(p);
    assert.equal(blob(b), expected, "PINNED_BLOB_MISMATCH: " + name);
    return [name,b];
  }));
}

function replaceIndex(original) {
  const source = original.toString("utf8");
  const anchor = /([ \t]*<button type="button" @click="navigateTo\('researcher_login'\)"[^\r\n]*<\/button>)(\r?\n)/g;
  const matches = Array.from(source.matchAll(anchor));
  assert.equal(matches.length,1,"RESEARCHER_NAV_ANCHOR_CHANGED");
  assert(!source.includes(ADMIN),"ADMIN_LINK_ALREADY_PRESENT");
  const indent = matches[0][1].match(/^[ \t]*/)[0];
  const link = `${indent}<a href="${ADMIN}" referrerpolicy="no-referrer" class="min-h-[44px] lg:min-h-0 px-3 py-2 lg:py-1 rounded lg:ml-1 border border-[#c5a059] text-[#c5a059] hover:bg-[#c5a059] hover:text-[#1e3a2c] font-bold text-center" x-text="lang === 'en' ? 'Administrative Center' : 'Central Administrativa'">Central Administrativa</a>`;
  const replacement = source.replace(anchor, (_all,button,eol) => button + eol + link + eol);
  assert.equal(replacement.replace(link + matches[0][2],""),source,"UNEXPECTED_INDEX_CHANGE");
  return Buffer.from(replacement,"utf8");
}

function build(baseRoot, approvedRoot) {
  const base = readPinned(baseRoot,basePins);
  const approved = readPinned(approvedRoot,approvedPins);
  const old = JSON.parse(base["data_publications.json"]);
  const migrated = JSON.parse(approved["data_publications.json"]);
  assert.equal(old.length,65); assert.equal(migrated.length,65);
  const counts = {1:0,2:0,3:0};
  for (let i=0;i<65;i++) {
    const {subarea_id:legacy,...before} = old[i];
    const {domain_id:domain,...after} = migrated[i];
    assert(Number.isSafeInteger(legacy)); assert([1,2,3].includes(domain));
    assert.deepEqual(before,after,"NON_CLASSIFICATION_CHANGE: record " + (i+1));
    counts[domain]++;
  }
  assert.deepEqual(counts,{1:24,2:19,3:22});
  // Evaluate only the hash-pinned, reviewed validator in a resource-limited VM.
  const context = vm.createContext({URL,module:{exports:{}},JSON});
  vm.runInContext(approved["js/content-safety.js"].toString("utf8"), context, {timeout:1000});
  const validator = context.module.exports;
  for (const [key,file] of Object.entries(datasets)) {
    const data = file === "data_publications.json" ? migrated : JSON.parse(base[file]);
    assert.equal(validator.validate(key,data),true,"PUBLIC_VALIDATOR_REJECTED: " + key);
  }
  assert.equal(validator.validate("publications",old),false,"LEGACY_CLASSIFICATION_ACCEPTED");
  assert.equal(validator.validate("publications",[{...migrated[0],domain_id:4}]),false,"INVALID_DOMAIN_ACCEPTED");
  assert.equal(validator.validate("researchers",[{...JSON.parse(base["data_researchers.json"])[0],domain_id:4}]),false);
  const app = base["js/app_core.js"].toString("utf8");
  assert(app.includes("'researcher_login': () => renderRestrictedMaintenance(this)"));
  assert(app.includes("'researcher_area': () => renderRestrictedMaintenance(this)"));
  const outputs = {"data_publications.json":approved["data_publications.json"],"js/content-safety.js":approved["js/content-safety.js"],"index.html":replaceIndex(base["index.html"])};
  const record = {status:"OFFLINE_PUBLIC_ALIGNMENT_CANDIDATE_ONLY",base:BASE,approvedDev:APPROVED_DEV,publicActiveObserved:PUBLIC_ACTIVE_OBSERVED,publicActiveSourceNotYetReconciled:true,classification:counts,records:65,nonClassificationFieldsPreserved:true,publicDatasetsValidated:Object.keys(datasets),researcherMaintenancePreserved:true,adminLink:ADMIN,outputs:Object.fromEntries(Object.entries(outputs).map(([p,b])=>[p,{gitBlob:blob(b),sha256:sha256(b)}])),blockers:["Reconcile active public deployment's source and exact diff with main", "Build full allowlisted static candidate and run browser regression in pt/en/es on desktop/mobile", "Independent/formal review gate for publishing; separately authorize public candidate upload, preview, and traffic promotion"],publishingEnabled:false,deployPerformed:false};
  return {outputs,record};
}

function emit(baseRoot,approvedRoot,outDir) {
  const {outputs,record}=build(baseRoot,approvedRoot);
  const root=path.resolve(outDir);
  assert(!fs.existsSync(root),"OUTPUT_MUST_BE_NEW");
  for (const input of [baseRoot,approvedRoot]) {
    const p=fs.realpathSync(input); assert(root!==p&&!root.startsWith(p+path.sep),"OUTPUT_WITHIN_INPUT");
  }
  fs.mkdirSync(root,{recursive:false,mode:0o700});
  for (const [name,data] of Object.entries(outputs)) {
    const target=path.join(root,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,data,{flag:"wx"});
  }
  // Receipt stays separate from the three public replacement assets.
  return record;
}

if (require.main === module) {
  assert.equal(process.argv.length,5,"usage: node public-alignment-preflight.cjs BASE_PINNED_FILES APPROVED_DEV_FILES NEW_OUTPUT_DIR");
  console.log(JSON.stringify(emit(...process.argv.slice(2)),null,2));
}
module.exports={build,emit,basePins,approvedPins};
