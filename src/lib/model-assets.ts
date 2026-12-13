import * as ort from "onnxruntime-web/wasm";

declare const __ML_ASSETS__: Record<string, { url: string; sha256: string }>;
export const modelAssets = __ML_ASSETS__;

export function configureModelRuntime() {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = {
    wasm: new URL(modelAssets["ort-wasm-simd-threaded.wasm"].url, location.origin).href,
    mjs: new URL(modelAssets["ort-wasm-simd-threaded.mjs"].url, location.origin).href,
  };
}

export async function loadModel(name: string, signal?: AbortSignal) {
  const asset = modelAssets[name];
  if (!asset) throw new Error("Model is not included in this build");
  configureModelRuntime();
  const response = await fetch(asset.url, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(240000)]) : AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error("Model could not be loaded");
  const buffer = await response.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  if (actual !== asset.sha256) throw new Error("Model version does not match this build");
  return ort.InferenceSession.create(buffer, { executionProviders: ["wasm"] });
}
