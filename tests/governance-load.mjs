// Local, isolated, read-only after synthetic schema setup.
import { setup, rpc, db } from "./settlement-db.mjs";
import assert from "node:assert/strict";
try {
  await setup();
  await rpc("farmer","market_book");
  const times = [];
  let errors = 0;
  const start = performance.now();
  await Promise.all(Array.from({length:3}, async () => {
    for (let i=0;i<10;i++) {
      const t = performance.now();
      try { assert.ok(Array.isArray((await rpc("farmer","market_book")).orders)); }
      catch { errors++; }
      times.push(performance.now()-t);
    }
  }));
  const elapsed = performance.now()-start;
  times.sort((a,b)=>a-b);
  console.log({errors,p50ms:times[14],p95ms:times[28],readsPerSecond:30000/elapsed});
  assert.equal(errors,0);
} finally { await db.end(); }
