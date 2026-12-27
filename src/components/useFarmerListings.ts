import { useCallback, useEffect, useState } from "react";
import { marketEvent, marketKey, ownLots, readObject, record, type SaleLot } from "@/lib/farmer-market";
import { rpc } from "@/pages/settlement";

type Snapshot = { owner: string; rows: SaleLot[] };

function localInventory() {
  const { deals } = readObject(marketKey);
  return ownLots().map(lot => {
    const committed = Array.isArray(deals) ? deals.reduce((sum: number, raw: unknown) => {
      const deal = record(raw);
      if (deal.lotId !== lot.id) return sum;
      const kg = ["collected", "payment_pending", "paid"].includes(String(deal.status))
        ? deal.actualAcceptedKg : deal.quantityKg;
      return sum + (typeof kg === "number" && Number.isFinite(kg) && kg > 0 ? kg : 0);
    }, 0) : 0;
    return { ...lot, available: Math.max(0, lot.quantityKg - committed) };
  });
}

export function useFarmerListings(owner: string | undefined, active: boolean) {
  const [local, setLocal] = useState(localInventory);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(i => i + 1), []);
  useEffect(() => {
    if (!active) return;
    let disposed = false, busy = false;
    async function refresh() {
      if (!owner || busy) return;
      busy = true;
      try {
        const rows = await rpc<SaleLot[]>("my_listings");
        if (!Array.isArray(rows)) throw Error("invalid");
        if (!disposed) {
          setSnapshot({owner,rows});
          setFailed(false);
        }
      } catch {
        if (!disposed) setFailed(true);
      } finally { busy = false; }
    }
    const reload = () => {
      setLocal(localInventory());
      void refresh();
    };
    const events = ["storage", marketEvent, "focus", "online"];
    events.forEach(name => window.addEventListener(name, reload));
    reload();
    const timer = owner && window.setInterval(() => { if (!document.hidden) void refresh(); }, 15000);
    return () => {
      disposed = true;
      if (timer) clearInterval(timer);
      events.forEach(name => window.removeEventListener(name, reload));
    };
  }, [owner, active, attempt]);

  const rows = owner && snapshot?.owner === owner ? snapshot.rows : undefined;
  const copies = new Map(local.map(lot => [lot.id,lot]));
  const lots: (SaleLot & {available:number|null; remoteOnly:boolean; editable:boolean})[] = (rows || []).map(row => {
    const copy = copies.get(row.id);
    copies.delete(row.id);
    // The publishing browser keeps its original photo files and edit authority.
    return { ...copy, ...row, photos: copy?.photos.length ? copy.photos : row.photos,
      available: row.quantityKg, remoteOnly: !copy, editable: !!copy && !row.locked && !failed };
  });
  for (const lot of copies.values()) {
    lots.push({...lot, available: owner ? null : lot.available, remoteOnly:false, editable: !owner || !!rows && !failed});
  }
  return {lots, failed, retry, pending: !!owner && !rows && !failed};
}
