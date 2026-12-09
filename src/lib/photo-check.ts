export const SCAN_MODEL_VERSIONS = {
  presence: '0357e22c6ba8', condition: '8f500faf23b8', variety: 'f96a2acba6bd-rejection-v1', leaf: 'a7e71f02af65-calibrated-v1',
} as const;

export class PhotoCheckError extends Error {
  constructor(public code: string, public stage = 'photo') { super(code); }
}

type Diagnostic = { stage: string; elapsedMs: number; outcome: string; score?: number; version?: string; brightness?: number; contrast?: number; sharpness?: number };
const diagnostics: Diagnostic[] = [];
export const readScanDiagnostics = () => diagnostics.map(item => ({ ...item }));
function recordDiagnostic(entry: Diagnostic) { diagnostics.push(entry); if (diagnostics.length > 20) diagnostics.shift(); }

export async function modelCheck<T>(stage: keyof typeof SCAN_MODEL_VERSIONS, task: Promise<T>, timeoutMs = 45000): Promise<T> {
  const started = performance.now();
  let timer: ReturnType<typeof setTimeout>;
  const entry: Diagnostic = { stage, elapsedMs: 0, outcome: 'ok', version: SCAN_MODEL_VERSIONS[stage] };
  try {
    const value = await Promise.race([task, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new PhotoCheckError('model_timeout', stage)), timeoutMs);
    })]);
    if (typeof value === 'number') entry.score = value;
    else if (value && typeof value === 'object') entry.score = Number('defectScore' in value ? value.defectScore : 'score' in value ? value.score : undefined);
    if (!Number.isFinite(entry.score)) delete entry.score;
    return value;
  } catch (error) {
    const failure = error instanceof PhotoCheckError ? error : new PhotoCheckError('model_unavailable', stage);
    entry.outcome = failure.code;
    throw failure;
  } finally {
    clearTimeout(timer); entry.elapsedMs = Math.round(performance.now() - started);
    recordDiagnostic(entry);
  }
}

export async function decodePotatoPhoto(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) throw new PhotoCheckError('photo_format');
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const jpeg = header[0] === 255 && header[1] === 216 && header[2] === 255;
  const png = [137,80,78,71,13,10,26,10].every((value, index) => header[index] === value);
  const webp = String.fromCharCode(...header.slice(0,4)) === 'RIFF' && String.fromCharCode(...header.slice(8,12)) === 'WEBP';
  if (!jpeg && !png && !webp) throw new PhotoCheckError('photo_decode');
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { throw new PhotoCheckError('photo_decode'); }
  if (Math.min(bitmap.width, bitmap.height) < 128 || Math.max(bitmap.width, bitmap.height) > 8000) {
    bitmap.close(); throw new PhotoCheckError('photo_dimensions');
  }
  return bitmap;
}

export async function checkPhotoQuality(file: File) {
  const started = performance.now();
  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await decodePotatoPhoto(file);
    const scale = Math.min(512 / Math.max(bitmap.width, bitmap.height), 1);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new PhotoCheckError('photo_decode');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const gray = new Float32Array(pixels.length / 4);
    let sum = 0, squares = 0, clipped = 0;
    for (let i = 0; i < gray.length; i++) {
      const value = .299 * pixels[i*4] + .587 * pixels[i*4+1] + .114 * pixels[i*4+2];
      gray[i] = value; sum += value; squares += value * value; if (value > 248) clipped++;
    }
    const brightness = sum / gray.length, contrast = Math.sqrt(Math.max(0, squares / gray.length - brightness ** 2));
    let edges = 0, edgeSquares = 0, count = 0;
    for (let y = 1; y < canvas.height - 1; y++) for (let x = 1; x < canvas.width - 1; x++) {
      const i = y * canvas.width + x;
      const edge = 4 * gray[i] - gray[i-1] - gray[i+1] - gray[i-canvas.width] - gray[i+canvas.width];
      edges += edge; edgeSquares += edge * edge; count++;
    }
    const sharpness = edgeSquares / count - (edges / count) ** 2;
    if (brightness < 35) throw new PhotoCheckError('photo_dark');
    if (clipped / gray.length > .95) throw new PhotoCheckError('photo_bright');
    // Reject only severely flat/blurry images; this is capture guidance, not a calibrated focus detector.
    if (sharpness < 35 && contrast < 20) throw new PhotoCheckError('photo_blurry');
    const quality = { brightness, contrast, sharpness };
    recordDiagnostic({ stage: 'photo', outcome: 'ok', elapsedMs: Math.round(performance.now()-started), ...quality });
    return quality;
  } catch (error) {
    recordDiagnostic({ stage: 'photo', outcome: error instanceof PhotoCheckError ? error.code : 'photo_decode', elapsedMs: Math.round(performance.now()-started) });
    throw error;
  } finally { bitmap?.close(); }
}

export async function centreCropPhoto(file: File) {
  const bitmap = await decodePotatoPhoto(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = Math.min(side, 1600);
    const context = canvas.getContext('2d'); if (!context) throw new PhotoCheckError('photo_decode');
    context.drawImage(bitmap, (bitmap.width-side)/2, (bitmap.height-side)/2, side, side, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', .95));
    if (!blob) throw new PhotoCheckError('photo_decode');
    return new File([blob], 'potato-crop.jpg', { type: 'image/jpeg' });
  } finally { bitmap.close(); }
}
