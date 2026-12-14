import * as ort from "onnxruntime-web/wasm";

declare const __ML_ASSETS__: Record<string, { url: string; sha256: string }>;
export const modelAssets = __ML_ASSETS__;
const runtime = "ort-wasm-simd-threaded.wasm";
const packed = import.meta.env.MODE === "production" && typeof DecompressionStream === "function";
if (packed) {
  for (const name of ["potato_object_clip.onnx", runtime]) {
    const asset = modelAssets[name];
    asset.url = asset.url.replace("?", ".packed?");
  }
}

// Explicit gzip containers keep cache entries independent of HTTP content encoding.
export function modelBytes(response: Response, url: string) {
  if (!url.includes(".packed?") || !response.body) return response.arrayBuffer();
  return new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}

export function configureModelRuntime() {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = {
    wasm: new URL(modelAssets["ort-wasm-simd-threaded.wasm"].url, location.origin).href,
    mjs: new URL(modelAssets["ort-wasm-simd-threaded.mjs"].url, location.origin).href,
  };
}

async function verifiedBytes(name: string, signal?: AbortSignal) {
  const asset = modelAssets[name];
  if (!asset) throw new Error("Model is not included in this build");
  const response = await fetch(asset.url, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(240000)]) : AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error("Model could not be loaded");
  const buffer = await modelBytes(response, asset.url);
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  if (actual !== asset.sha256) throw new Error("Model version does not match this build");
  return buffer;
}

let runtimeReady: Promise<void> | undefined;
export async function loadModel(name: string, signal?: AbortSignal) {
  configureModelRuntime();
  if (packed && !runtimeReady) {
    runtimeReady = verifiedBytes(runtime).then(bytes => {
      ort.env.wasm.wasmBinary = bytes;
    }).catch(error => {
      runtimeReady = undefined;
      throw error;
    });
  }
  const [buffer] = await Promise.all([verifiedBytes(name, signal), runtimeReady]);
  return ort.InferenceSession.create(buffer, { executionProviders: ["wasm"] });
}
