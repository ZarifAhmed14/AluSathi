import type { SaleLot } from "./farmer-market";

export async function publishSharedLot(lot: SaleLot) {
  try {
    const response = await fetch(`/api/public-listings/${encodeURIComponent(lot.id)}`, {
      method: "PUT", credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-AluSathi-Request": "1" },
      body: JSON.stringify(lot), signal: AbortSignal.timeout(20000),
    });
    if (!response.ok || (await response.json()).id !== lot.id) throw new Error("shared_publish_failed");
  } catch { throw new Error("shared_publish_failed"); }
}
