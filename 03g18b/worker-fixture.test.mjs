import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import v1 from "./worker-v1.mjs";
import v2 from "./worker-v2.mjs";

const origin = "https://fixture.invalid";
for (const [version,worker] of [["baseline-v1",v1],["candidate-v2",v2]]) {
  for (const path of ["/","/health"]) test(version+" "+path,async()=>{
    const response=await worker.fetch(new Request(origin+path));
    assert.equal(response.status,200);
    assert.equal(response.headers.get("X-LCM-Sandbox-Version"),version);
    assert.equal(response.headers.get("Cache-Control"),"no-store");
    assert.equal(response.headers.get("Content-Type"),"application/json; charset=utf-8");
    assert.deepEqual(await response.json(),{environment:"synthetic-release-sandbox",version,content:"FICTITIOUS_ONLY",production:false});
  });
  test(version+" rejects POST without action",async()=>{
    const response=await worker.fetch(new Request(origin+"/health",{method:"POST",body:"synthetic"}));
    assert.equal(response.status,405);
    assert.equal(response.headers.get("Allow"),"GET");
  });
  test(version+" rejects unrelated path",async()=>{
    assert.equal((await worker.fetch(new Request(origin+"/unrelated"))).status,404);
  });
  test(version+" ignores input parameters; no echo or external fetch",async()=>{
    const response=await worker.fetch(new Request(origin+"/health?test=do-not-echo"));
    const body=await response.text();
    assert.ok(!body.includes("do-not-echo"));
    assert.ok(body.includes(version));
  });
}
test("only intended version marker changes",()=>{
  const first=readFileSync(new URL("./worker-v1.mjs",import.meta.url),"utf8");
  const candidate=readFileSync(new URL("./worker-v2.mjs",import.meta.url),"utf8");
  assert.equal(first.replace("baseline-v1","candidate-v2"),candidate);
  assert.notEqual(createHash("sha256").update(first).digest("hex"),createHash("sha256").update(candidate).digest("hex"));
});
test("rollback observation can distinguish identical response schemas",async()=>{
  const [prior,successor,restored]=await Promise.all([v1,v2,v1].map(worker=>worker.fetch(new Request(origin+"/health"))));
  assert.deepEqual([prior,successor,restored].map(response=>response.headers.get("X-LCM-Sandbox-Version")),["baseline-v1","candidate-v2","baseline-v1"]);
});
