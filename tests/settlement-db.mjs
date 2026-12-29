// Isolated localhost only. No application env, remote URL, existing DB or real accounts.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";

const dir = resolve("../AluSathi-payment-evidence");
const { Pool } = createRequire(dir + "/package.json")("pg");
const database = "test_" + randomUUID().replaceAll("-", "");
const config = {
  host: "127.0.0.1",
  port: 55549,
  user: "settlement",
  password: readFileSync(dir + "/pw", "utf8").trim(),
};
export const users = Object.fromEntries(
  ["farmer", "buyer", "other", "third", "admin"].map((role) => [role, randomUUID()])
);
export const db = new Pool({ ...config, database });
export async function setup() {
  const root = new Pool({ ...config, database: "postgres" });
  try {
    await root.query("create database " + database);
    for (const role of ["anon", "authenticated"]) {
      if (!(await root.query("select from pg_roles where rolname=$1", [role])).rowCount)
        await root.query("create role " + role);
    }
  } finally {
    await root.end();
  }
  await db.query(
    "create schema auth;create table auth.users(id uuid primary key);grant usage on schema auth to authenticated,anon;" +
      "create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;" +
      "create function auth.jwt() returns jsonb language sql as $$select current_setting('request.jwt.claims',true)::jsonb$$"
  );
  for (const name of [
    "202611230001_mobile_records",
    "20261021000000_marketplace",
    "20261110000000_marketplace_security",
    "20261218000100_buyer_requests",
    "20261218000200_agent_store",
    "20261218000300_agent_inbox",
    "20261219000100_agent_retries",
    "20261227000100_discovery",
    "20261227000200_settlement",
    "20261227000300_coordination",
    "20261228000100_farmer_inventory",
    "20261228000200_marketplace_grants",
    "20261228000300_income",
    "20261228000400_comparison_basis",
  ]) {
    if (name === "20261228000200_marketplace_grants") {
      // Reproduce hosted default grants that a clean local PostgreSQL database lacks.
      await db.query("grant truncate, references, trigger on public.market_lots to anon,authenticated");
    }
    await db.query(readFileSync("supabase/migrations/" + name + ".sql", "utf8"));
  }
  const regression = readFileSync("tests/marketplace-auth.sql", "utf8")
    .replace(/^\\set.*$/m, "")
    .replace("\\gset", ";")
    .replace(":'offer_id'", "(select id::text from public.market_offers limit 1)")
    .replaceAll(":'offer_id'", "current_setting('test.offer_id')::uuid");
  await db.query(regression);
  console.log("PASS marketplace-auth.sql (psql variables expanded)");
  await db.query("insert into auth.users select unnest($1::uuid[])", [Object.values(users)]);
}
export async function query(role, sql, values = []) {
  const client = await db.connect();
  try {
    await client.query("begin");
    await client.query("set local role authenticated");
    await client.query(
      "select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)",
      [users[role], JSON.stringify({ app_metadata: { role } })]
    );
    const result = await client.query(sql, values);
    await client.query("commit");
    return result.rows[0]?.value;
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}
const methods = {
  mobile_record_put:["p_key","p_value","p_expected"],
  market_trade: ["p_key", "p_action", "p_data"],
  market_book: [],
  market_my_listings: [],
  market_restock: ["p_id","p_version","p_key","p_data"],
  market_coordination: [],
  market_coordinate: ["p_key", "p_action", "p_data"],
  market_photo: ["p_photo"],
  market_action: ["p_id", "p_version", "p_key", "p_action", "p_data"],
};
export function rpc(role, method, params = {}) {
  if (!Object.hasOwn(methods, method) || !Object.hasOwn(users, role)) throw Error("denied");
  const fields = methods[method];
  if (Object.keys(params).some(k => !fields.includes(k))) throw Error("unexpected RPC field");
  return query(
    role,
    "select public." + method + "(" + fields.map((_, i) => "$" + (i + 1)).join(",") + ") as value",
    fields.map((k) => params[k])
  );
}

export const secret = randomUUID();
export async function agentSetup() {
  await setup();
  await db.query(
    "insert into alusathi_private.agent_config values(true,encode(sha256(convert_to($1,'UTF8')),'hex'))",
    [secret]
  );
}
export async function worker(op, args = {}, key = secret) {
  return (await db.query("select public.alusathi_agent_store($1,$2,$3) result", [key, op, args])).rows[0]
    .result;
}
