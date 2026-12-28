import { aiHeaders } from "../mobile/runtime";
async function resized(url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const scale = Math.min(1, 640 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.75);
}

export type Review = {
  choice: 'leaf' | 'potato' | 'other' | 'unclear';
  variety: 'diamant' | 'asterix' | 'lal_pakri' | 'hagrai' | 'unknown';
  damage: 'marks' | 'clear' | 'unclear';
};

// Pick which model runs first. Colour alone never confirms a plant.
export async function foliageFirst(url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, 32, 32);
  const pixels = ctx.getImageData(0, 0, 32, 32).data;
  let green = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i+1] > pixels[i]*1.08 && pixels[i+1] > pixels[i+2]*1.1) green++;
  }
  return green > 0.18 * 1024;
}

const reviews = new Map<string, { expires: number; value: Review }>();

export async function reviewPhoto(url: string, signal: AbortSignal): Promise<Review | null> {
  try {
    const data = await resized(url);
    if (data.length > 399900) return null;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
    const key = Array.from(new Uint8Array(digest)).join('.');
    const saved = reviews.get(key);
    if (saved && saved.expires > Date.now()) return saved.value;
    // No photo bytes leave the device until the server confirms configuration.
    const capability = await fetch('/api/today-ai?capability=photo', {
      headers: { 'X-Photo-Capability': '1' }, cache: 'no-store',
      signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
    });
    if (!capability.ok || (await capability.json()).photoAvailable !== true || signal.aborted) return null;
    const response = await fetch('/api/today-ai', {
      method: 'POST', signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      headers: { ...aiHeaders(), 'Content-Type': 'application/json', 'X-Photo-Review': '1' },
      body: JSON.stringify({ review: 'photo', data }),
    });
    if (!response.ok) return null;
    const result = await response.json();
    if (result.mode !== 'ai' || signal.aborted) return null;
    if (reviews.size >= 64) reviews.delete(reviews.keys().next().value!);
    const value = { choice: result.choice, variety: result.variety, damage: result.damage };
    reviews.set(key, { value, expires: Date.now() + 3 * 3600000 });
    return value;
  } catch { return null; }
}
