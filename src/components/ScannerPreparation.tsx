import { useEffect, useRef, useState } from "react";
import { modelAssets, modelBytes } from "@/lib/model-assets";
import { SCAN_MODEL_VERSIONS } from "@/lib/photo-check";

const files = [
  "potato_object_clip.onnx", "potato_presence.onnx", "alusathi_tuber_binary.onnx",
  "potato_variety.onnx", "potato_leaf.onnx", "potato_leaf_disease.onnx",
  "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm",
  "potato_leaf.json", "potato_variety.json",
].map(name => {
  const asset = modelAssets[name];
  const version = name === "potato_leaf.json" ? SCAN_MODEL_VERSIONS.leaf :
    name === "potato_variety.json" ? SCAN_MODEL_VERSIONS.variety : null;
  return { ...asset, url: version ? `/models/${name}?v=${version}` : asset.url };
});

const cacheName = "ml-assets-v2";

async function verified(response: Response, expected: string, url: string) {
  const hash = await crypto.subtle.digest("SHA-256", await modelBytes(response,url));
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("") === expected;
}

export default function ScannerPreparation({ bn, disabled }: { bn: boolean; disabled: boolean }) {
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [ready, setReady] = useState(false);
  const current = useRef<AbortController>();
  useEffect(() => {
    let active = true;
    async function refresh() {
      if (current.current) return;
      let available = false;
      try {
        if (navigator.serviceWorker?.controller && window.caches) {
          const entries = await Promise.all(files.map(({ url }) => caches.match(url, { cacheName })));
          available = entries.every(Boolean);
        }
      } catch {
        // Offline storage is not accessible on this browser.
      }
      if (active && !current.current) setReady(available);
    }
    void refresh();
    window.addEventListener("focus", refresh);
    navigator.serviceWorker?.addEventListener("controllerchange", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
      navigator.serviceWorker?.removeEventListener("controllerchange", refresh);
      current.current?.abort();
    };
  }, []);
  const t = (b: string, e: string) => bn ? b : e;
  async function prepare() {
    const controller = new AbortController();
    current.current = controller;
    setProgress(0);
    setMessage("");
    try {
      if (!navigator.serviceWorker?.controller || !window.caches) {
        setMessage(t("অনলাইনে পাতা রিলোড করে আবার চেষ্টা করুন।", "Reload online to activate offline storage."));
        return;
      }
      const cache = await caches.open(cacheName);
      let done = 0;
      for (const { url, sha256 } of files) {
        controller.signal.throwIfAborted();
        const existing = await cache.match(url, { ignoreVary: true });
        if (!existing || !await verified(existing, sha256, url)) {
          if (existing) await cache.delete(url);
          const response = await fetch(url, { cache: "reload", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(300000)]) });
          if (!response.ok || !await verified(response.clone(), sha256, url)) {
            await cache.delete(url);
            throw new Error();
          }
          controller.signal.throwIfAborted();
          await cache.put(url, response);
        }
        // Module imports can supply a different Origin header from fetch().
        // Normalize only this hash-verified, public runtime asset.
        if (url === modelAssets["ort-wasm-simd-threaded.mjs"].url) {
          const runtime = await cache.match(url, { ignoreVary: true });
          if (!runtime) throw new Error();
          if (runtime.headers.has("vary")) {
            const bytes = await runtime.arrayBuffer();
            await cache.put(url, new Response(bytes, { headers: { "Content-Type": "text/javascript" } }));
          }
        }
        setProgress(++done);
      }
      if (!(await Promise.all(files.map(f => cache.match(f.url)))).every(Boolean)) throw new Error();
      setReady(true);
    } catch {
      setMessage(controller.signal.aborted ? t("ডাউনলোড বন্ধ হয়েছে।", "Download stopped.") :
        t("নেটওয়ার্ক ও খালি জায়গা দেখে আবার চেষ্টা করুন।", "Check connection and free space, then retry."));
    } finally {
      current.current = undefined;
      setProgress(null);
    }
  }
  const size = modelAssets["potato_object_clip.onnx"].url.includes(".packed?") ? 110 : 140;
  return <div className="my-3 text-sm">
    {progress === null ? !ready && <button type="button" className="secondary-main" disabled={disabled} onClick={prepare}>
      {t("ওয়াই-ফাই দিয়ে ডাউনলোড করুন", "Download on Wi-Fi")}
    </button> : <>
      <progress max={files.length} value={progress} aria-label={t("ডাউনলোডের অগ্রগতি", "Download progress")} /> {progress}/{files.length}
      <button type="button" className="secondary-main" onClick={() => current.current?.abort()}>{t("বন্ধ করুন", "Stop")}</button>
    </>}
    <p role="status">{message || (ready ? t("অফলাইনে স্ক্যানের জন্য প্রস্তুত", "Ready to scan offline") : t(`প্রথমবার প্রায় ${size.toLocaleString("bn-BD")} এমবি। ওয়াই-ফাই ব্যবহার করুন।`, `About ${size} MB the first time. Use Wi-Fi.`))}</p>
  </div>;
}
