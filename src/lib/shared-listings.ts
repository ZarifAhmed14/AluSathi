import { getAccessToken } from "@/integrations/supabase/client";
import type { SaleLot } from "./farmer-market";
import { readObject } from "./farmer-market";

export async function publishSharedLot(lot: SaleLot, original?:string, coordination?:object) {
  try {
    const token = getAccessToken();
    const response = await fetch(`/api/public-listings/${encodeURIComponent(lot.id)}`, {
      method: "PUT", credentials: "same-origin",
      headers: { ...(token ? { Authorization: "Bearer " + token } : {}), "Content-Type": "application/json", "X-AluSathi-Request": "1" },
      body: JSON.stringify({ ...lot, agentPreferences: { original, coordination, minimumNetPrice: readObject("alusathi-farmer-profile-v1").minimumNetPrice, paymentTiming: readObject("alusathi-farmer-profile-v1").paymentTiming } }), signal: AbortSignal.timeout(20000),
    });
    if (response.status === 503 && (await response.json()).error === "shared_database_not_configured") {
      throw new Error("shared_database_not_configured");
    }
    if (!response.ok || (await response.json()).id !== lot.id) throw new Error("shared_publish_failed");
  } catch (error) {
    if (error instanceof Error && error.message === "shared_database_not_configured") throw error;
    throw new Error("shared_publish_failed");
  }
}
