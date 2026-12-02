import type { CloudDriver, CloudRecord } from "./store";

export function cloudDriver(token: () => string | null): CloudDriver {
  const base = import.meta.env.VITE_SUPABASE_URL;
  async function request(path: string, body?: unknown) {
    const jwt = token(); if (!jwt) throw new Error("sign_in_required");
    const response = await fetch(`${base}/rest/v1/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error(`sync_${response.status}`);
    return response.json();
  }
  return {
    list: async () => await request("mobile_records?select=record_key,value,version") as CloudRecord[],
    put: async (key, value, expected) => {
      const result = await request("rpc/mobile_record_put", { p_key: key, p_value: value, p_expected: expected });
      if (!result || result.record_key !== key || typeof result.conflict !== "boolean") throw new Error("invalid_sync_response");
      return result;
    },
  };
}
