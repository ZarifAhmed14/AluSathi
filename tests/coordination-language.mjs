import assert from "node:assert/strict";
import handler from "../api/agent03.mjs";
const site = "https://site.example";
const account = crypto.randomUUID();
const id = crypto.randomUUID();
Object.assign(process.env, {
  ALUSATHI_AGENT_GROQ_KEY: "synthetic",
  ALUSATHI_AGENT_STORE_SECRET: "synthetic",
  ALUSATHI_SITE_ORIGIN: site,
  VITE_SUPABASE_URL: "https://db.example",
  VITE_SUPABASE_PUBLISHABLE_KEY: "synthetic",
});
let granted = false,
  topic = "price",
  calls = 0;
globalThis.fetch = async (url, opts) => {
  if (url === "https://db.example/auth/v1/user") return Response.json({ id: account });
  const body = JSON.parse(opts.body);
  if (url === "https://db.example/rest/v1/rpc/alusathi_agent_store") {
    assert.deepEqual(body.args, { account, id, revision: 1 });
    assert.equal(body.op, "language");
    return Response.json(granted);
  }
  assert.equal(new URL(url).hostname, "api.groq.com");
  calls++;
  assert.equal(body.max_completion_tokens, 64);
  assert.ok(![id, account, "01700000000", "buyer@example.com"].some((s) => opts.body.includes(s)));
  if (!topic) return new Response(null, { status: 503 });
  return Response.json({ choices: [{ message: { content: JSON.stringify({ topic, approve: true }) } }] });
};
async function invoke(signed = true) {
  const req = {
    method: "POST",
    url: "/api/agent03/language",
    headers: {
      origin: site,
      "x-alusathi-request": "1",
      "content-type": "application/json",
      authorization: signed ? "Bearer " + crypto.randomUUID() : "",
    },
    body: { id, revision: 1, account: "untrusted", text: "দাম? 01700000000 buyer@example.com" },
  };
  const res = {
    setHeader() {},
    end(body) {
      this.body = JSON.parse(body);
    },
  };
  await handler(req, res);
  return res;
}
assert.equal((await invoke(false)).statusCode, 401);
assert.deepEqual((await invoke()).body, { topic: "review" });
granted = 404;
assert.deepEqual((await invoke()).body, { topic: "review" });
assert.equal(calls, 0);
granted = true;
assert.deepEqual((await invoke()).body, { topic: "price" });
topic = "approve";
assert.deepEqual((await invoke()).body, { topic: "review" });
topic = null;
assert.equal((await invoke()).statusCode, 503);
assert.equal(calls, 3);
console.log(
  "PASS authenticated limited clarification, redaction, unexpected output and provider outage (mocked)"
);
