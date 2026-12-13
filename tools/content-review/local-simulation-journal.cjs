"use strict";
const {isAbsolute, join} = require("node:path");
const {mkdirSync,lstatSync} = require("node:fs");

function unavailable() { throw Error("JOURNAL_UNAVAILABLE"); }

// Only a trusted local harness selects the private directory. No network or hosted DB.
function openLocalJournal(directory) {
  let db;
  try {
    if (!isAbsolute(directory)) unavailable();
    mkdirSync(directory,{recursive:true,mode:0o700});
    const info=lstatSync(directory);
    if (!info.isDirectory() || (process.platform!=="win32" &&
        (info.uid!==process.getuid() || (info.mode & 0o077)))) unavailable();
    const file=join(directory,"simulation.sqlite");
    const existing=lstatSync(file,{throwIfNoEntry:false});
    if (existing && (!existing.isFile() || existing.nlink!==1)) unavailable();
    const {DatabaseSync}=require("node:sqlite");
    db=new DatabaseSync(file);
    db.exec(`
      PRAGMA busy_timeout=3000;
      PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS simulation_events_v1 (
        digest TEXT NOT NULL CHECK(length(digest)=64),
        seq INTEGER NOT NULL CHECK(seq>=0),
        stage TEXT NOT NULL,
        recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY(digest,seq),
        UNIQUE(digest,stage),
        CHECK((seq=0)=(stage='reserved'))
      ) STRICT;
    `);
    const control=require("./simulation-reconciliation.cjs").createControl(db,directory);
    // The unique insert and owner metadata commit together.
    // No read-before-write check, lease expiry or automatic replay.
    const reserve=db.prepare(`INSERT INTO simulation_events_v1(digest,seq,stage)
      VALUES (?,0,'reserved') ON CONFLICT(digest,seq) DO NOTHING`);
    const append=db.prepare(`INSERT INTO simulation_events_v1(digest,seq,stage)
      VALUES (?,?,?)`);
    const history=db.prepare(`SELECT stage FROM simulation_events_v1
      WHERE digest=? ORDER BY seq`);
    function safe(fn) {
      if (!db) unavailable();
      try { return fn(); } catch { unavailable(); }
    }
    return Object.freeze({
      reserve:(digest,userId)=>safe(()=>control.reserve(reserve,digest,userId)),
      release:digest=>safe(()=>control.release(digest)),
      inspect:digest=>safe(()=>control.inspect(digest)),
      pending:()=>safe(()=>control.pending()),
      decide:(...args)=>safe(()=>control.decide(...args)),
      append:(digest,seq,stage)=>safe(()=>append.run(digest,seq,stage).changes===1),
      history:digest=>safe(()=>history.all(digest).map(row=>row.stage)),
      close() { if (control.busy()) unavailable(); if (db) { safe(()=>db.close()); db=null; } }
    });
  } catch {
    try { db?.close(); } catch {}
    unavailable();
  }
}
module.exports={openLocalJournal};
