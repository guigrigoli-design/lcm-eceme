"use strict";
const assert=require("node:assert/strict"),{createCanonicalReader,REVISION}=require("./publication-canonical-reader.cjs");
(async()=>{
 const r=createCanonicalReader({request:fetch});
 assert.equal(await r.readHead(),REVISION,"CANONICAL_HEAD_DRIFT");
 const [news,events]=await Promise.all(["data_news.json","data_events.json"].map(path=>r.readCanonicalSnapshot({revision:REVISION,path})));
 assert.equal(news.rows.length,2);assert.equal(events.rows.length,1);assert.equal(news.assets.length,56);assert.deepEqual(news.assets,events.assets);
 assert.equal(await r.readHead(),REVISION,"CANONICAL_HEAD_DRIFT");
 console.log("CANONICAL_PUBLIC_READ_OK: revision, 2 news, 1 event, 56 images; no write");
})().catch(e=>{console.error("CANONICAL_PUBLIC_READ_FAILED",e.message);process.exitCode=1;});
