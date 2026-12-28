// Local synthetic sessions only. Never imported by the application.
import { createServer } from "vite";
import { randomUUID } from "node:crypto";
import { query, users, agentSetup, secret, worker, rpc } from "./settlement-db.mjs";
const port = 5189,
  host = "127.0.0.1",
  origin = "http://" + host + ":" + port;
const sessions = new Map();
await agentSetup();
for (const name of ["ALUSATHI_AGENT_GROQ_KEY", "TAVILY_API_KEY", "RESEND_API_KEY"]) delete process.env[name];
process.env.ALUSATHI_SITE_ORIGIN = origin;
process.env.ALUSATHI_AGENT_STORE_SECRET = secret;
process.env.ALUSATHI_LISTINGS_DB = ".local-data/coordination-" + randomUUID() + ".sqlite";
process.env.VITE_ENABLE_ACCOUNTS = "true";
process.env.VITE_SUPABASE_URL = origin;
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "isolated-test";
const { handleHosted, runPending } = await import("../server/agent-cloud.mjs");
async function read(req) {
  let body = "";
  req.setEncoding("utf8");
  for await (const part of req) {
    body += part;
    if (body.length > 4300000) throw Error("size");
  }
  return body;
}
const server = await createServer({
  server: { host, port, strictPort: true },
  plugins: [
    {
      name: "isolated-settlement",
      enforce: "pre",
      configureServer(s) {
        s.middlewares.use(async (req, res, next) => {
          if (req.headers.host !== host + ":" + port) {
            res.writeHead(403);
            return res.end();
          }
          const path = req.url.split("?")[0];
          if (!/^\/(__test|api\/|rest\/)/.test(path)) return next();
          res.setHeader("Cache-Control", "no-store");
          if (path === "/__test" && req.method === "GET") {
            res.setHeader("Content-Type", "text/html;charset=utf-8");
            return res.end(
              "<h1>AluSathi · Synthetic local accounts</h1><p>Use separate browser profiles. No money moves. No public listings.</p>" +
                Object.keys(users)
                  .map(
                    (k) =>
                      '<form action="/__test/' +
                      k +
                      '" method="post"><button style="font-size:20px;padding:12px">' +
                      k +
                      "</button></form>"
                  )
                  .join("")
            );
          }
          if (path === "/rest/v1/rpc/alusathi_agent_store" || path.startsWith("/api/public-listings")) {
            try {
              const body = await read(req);
              if (path.startsWith("/rest/")) {
                const data = JSON.parse(body);
                if (data.secret !== secret) throw Error("denied");
                return res.end(JSON.stringify(await worker(data.op, data.args)));
              }
              const token = req.headers.cookie?.match(/(?:^|; )settlement_test=([^;]+)/)?.[1];
              const role = sessions.get(token);
              if (
                req.method !== "GET" &&
                (!role ||
                  req.headers.origin !== origin ||
                  req.headers["x-alusathi-request"] !== "1" ||
                  req.headers.authorization !== "Bearer " + token)
              )
                throw Error("denied");
              const response = await handleHosted(req.url, {
                method: req.method,
                body,
                account: users[role],
                headers: {
                  cookie: req.headers.cookie?.match(/alusathi_market_owner=[a-f0-9]{64}/)?.[0],
                  "x-client-id": "local",
                },
                defer: (promise) => void promise,
              });
              response.headers.forEach((value, k) => res.setHeader(k, value.replace("; Secure", "")));
              res.statusCode = response.status;
              return res.end(Buffer.from(await response.arrayBuffer()));
            } catch (e) {
              console.error(e.message, e.where);
              res.writeHead(400);
              return res.end("{}");
            }
          }
          if(path==="/rest/v1/mobile_records" && req.method==="GET"){
            const token=req.headers.cookie?.match(/(?:^|; )settlement_test=([^;]+)/)?.[1];
            const role=sessions.get(token);
            if(!role || req.headers.authorization!=="Bearer "+token){res.writeHead(403);return res.end();}
            const rows=await query(role,"select coalesce(json_agg(t),'[]') as value from (select record_key,value,version from public.mobile_records) t");
            res.setHeader("Content-Type","application/json");
            return res.end(JSON.stringify(rows));
          }
          if (req.method !== "POST" || req.headers.origin !== origin) {
            res.writeHead(403);
            return res.end();
          }
          const name = path.split("/").pop();
          if (path === "/__test/" + name && Object.hasOwn(users, name)) {
            const token = randomUUID();
            sessions.set(token, name);
            res.writeHead(303, {
              "Set-Cookie": "settlement_test=" + token + "; HttpOnly; SameSite=Strict; Path=/",
              Location: "/transactions",
            });
            return res.end();
          }
          res.setHeader("Content-Type", "application/json");
          const token = req.headers.cookie?.match(/(?:^|; )settlement_test=([^;]+)/)?.[1];
          const role = sessions.get(token);
          if (path === "/api/agent03/language") {
            res.writeHead(503);
            return res.end("{}");
          }
          if (path === "/api/auth/session")
            return res.end(
              JSON.stringify(
                role ? { user: { id: users[role], app_metadata: { role } }, access_token: token } : {}
              )
            );
          if (!role || !path.startsWith("/rest/v1/rpc/") || req.headers.authorization !== "Bearer " + token) {
            res.writeHead(403);
            return res.end("{}");
          }
          try {
            let data = "";
            req.setEncoding("utf8");
            for await (const part of req) {
              data += part;
              if (data.length > 330000) throw Error("size");
            }
            res.end(JSON.stringify(await rpc(role, name, JSON.parse(data))));
          } catch (e) {
            if (e.message !== "denied") console.error(e.message, e.where);
            res.writeHead(400);
            res.end(JSON.stringify({ message: e.message === "stale" ? "stale" : "invalid" }));
          }
        });
      },
    },
  ],
});
await server.listen();
setInterval(() => runPending().catch((e) => console.error(e.message)), 5000).unref();
console.log(origin + "/__test");
