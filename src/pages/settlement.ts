import { getAccessToken } from "@/integrations/supabase/client";

type Trust = { completed: number; reviews: number; average: number | null };
type Parties = { id: string; version: number; variety: string };
export type Claim = {
  id: string;
  category: string;
  state: string;
  detail: string;
  reported_by: string;
  response: string;
  deadline: string;
  expired: boolean;
  resolved_at: string;
  amount: number;
  quantity_kg: number;
  stale: boolean;
  proposed_price: number;
  correction: string;
  proposed_kg: number;
  accepted_by: string;
  reason: string;
  photos: { owner: string; id: string }[];
};
export type Order = Parties & {
  buyer_id: string;
  lot_id: string;
  approved_pickup?: string;
  dialog_id?: string;
  estimate?: Record<string,string> | null;
  seller_id: string;
  buyer: Trust;
  seller: Trust;
  stage: string;
  due_on: string;
  corrected: number;
  restocked_kg: number | null;
  settled_price: number;
  agreed_value: number;
  price_kg: number;
  agreed_quantity_kg: number;
  kg: number | null;
  method: string;
  balance: number;
  credit: number;
  net: number;
  paid: number;
  refunded: number;
  payable: number;
  overdue: boolean;
  disputed: boolean;
  created_at: string;
  cases: Claim[];
  delivery: { id: string; status: string; received_kg: number; rejected_kg: number; collected_on: string };
  reports: {
    id: string;
    refund: boolean;
    amount: number;
    method: string;
    payment_date: string;
    status: string;
    suffix: string;
    confirmed_at: string;
  }[];
  reviews: {
    id: string;
    reviewer: string;
    subject: string;
    feedback: string;
    rating: number;
    state: string;
  }[];
  events: {
    id: string;
    actor_id: string;
    created_at: string;
    event_type: string;
    payload: {
      target: string;
      reason: string;
      quantity: number;
      from: string;
      to: string;
      before: { balance: number };
      after: { balance: number };
    };
  }[];
};
export type Book = {
  today: string;
  admin: boolean;
  orders: Order[];
  lots: { id: string; variety: string; district: string; available: number; seller: string; trust: Trust }[];
  offers: (Parties & {
    buyer: string;
    seller: string;
    quantity: number;
    price: number;
    date: string;
    timing: string;
    method: string;
    trust: Trust;
  })[];
};

export async function rpc<T>(name: "book" | "my_listings" | "restock" | "coordinate" | "coordination" | "action" | "trade" | "photo", body: object = {}): Promise<T> {
  const token = getAccessToken();
  if (!token) throw Error("session");
  const response = await fetch(
    import.meta.env.VITE_SUPABASE_URL.trim().replace(/\/$/, "") + "/rest/v1/rpc/market_" + name,
    {
      method: "POST",
      headers: {
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY.trim(),
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(16000),
      body: JSON.stringify(body),
    }
  );
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw Error(error?.message === "stale" ? "stale" : response.status >= 500 ? "network" : "invalid");
  }
  return response.json();
}

// Only fixed-size pixels leave the page. Discard metadata, filename and original container.
export async function normalize(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    !file.size ||
    file.size > 5 * 1024 * 1024
  )
    throw Error("file");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error("file");
  });
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 240;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const scale = Math.min(320 / bitmap.width, 240 / bitmap.height),
    w = bitmap.width * scale,
    h = bitmap.height * scale;
  ctx.drawImage(bitmap, (320 - w) / 2, (240 - h) / 2, w, h);
  bitmap.close();
  const data = ctx.getImageData(0, 0, 320, 240).data;
  let rgb = "";
  for (let i = 0; i < data.length; i += 4) rgb += String.fromCharCode(data[i], data[i + 1], data[i + 2]);
  return btoa(rgb);
}

export function draw(canvas: HTMLCanvasElement, encoded: string) {
  const pixels = atob(encoded);
  if (pixels.length !== 230400) throw Error("file");
  const image = new ImageData(320, 240);
  for (let i = 0, j = 0; i < pixels.length; i += 3, j += 4) {
    image.data[j] = pixels.charCodeAt(i);
    image.data[j + 1] = pixels.charCodeAt(i + 1);
    image.data[j + 2] = pixels.charCodeAt(i + 2);
    image.data[j + 3] = 255;
  }
  canvas.getContext("2d")!.putImageData(image, 0, 0);
}
