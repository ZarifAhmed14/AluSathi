import * as ort from "onnxruntime-web/wasm";
import { potatoImageTensor } from "@/lib/potato-image";
import { POTATO_MATCH_SCORE } from "@/lib/potato-presence-model";
import { SCAN_MODEL_VERSIONS } from "@/lib/photo-check";

const CLASSES = ["asterix", "diamant", "lal_pakri"] as const;
const MODEL_URL = `/models/potato_variety.onnx?v=${SCAN_MODEL_VERSIONS.variety}`;
let sessionPromise: Promise<ort.InferenceSession | null> | null = null;
let knownThreshold = 1;
let classThreshold = 1;

async function getSession() {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const response = await fetch(`/models/potato_variety.json?v=${SCAN_MODEL_VERSIONS.variety}`);
      if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) return null;
      const metadata = await response.json();
      if (metadata.model !== "potato_variety.onnx" ||
          JSON.stringify(metadata.classes) !== JSON.stringify(CLASSES) ||
          !Number.isFinite(metadata.knownThreshold) || metadata.knownThreshold < .5 || metadata.knownThreshold >= 1 ||
          !Number.isFinite(metadata.classThreshold) || metadata.classThreshold < .5 || metadata.classThreshold >= 1) {
        throw new Error("Invalid variety model manifest");
      }
      knownThreshold = metadata.knownThreshold;
      classThreshold = metadata.classThreshold;
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmPaths = "/";
      return ort.InferenceSession.create(MODEL_URL, { executionProviders: ["wasm"] });
    })().catch(error => {
      sessionPromise = null;
      throw error;
    });
  }
  return sessionPromise;
}

export async function scanPotatoVarietyOffline(file: File, presence: number): Promise<{ label: typeof CLASSES[number]; score: number } | null> {
  if (!(presence >= POTATO_MATCH_SCORE)) return null;
  const session = await getSession();
  if (!session) return null;
  const output = await session.run({ [session.inputNames[0]]: await potatoImageTensor(file) });
  const logits = Array.from(output.logits.data, Number);
  const known = Array.from(output.known_logit?.data || [], Number);
  if (known.length !== 1 || !Number.isFinite(known[0])) throw new Error("Invalid variety rejection output");
  if (1 / (1 + Math.exp(-known[0])) < knownThreshold) return null;
  if (logits.length !== CLASSES.length || logits.some(value => !Number.isFinite(value))) {
    throw new Error("Invalid variety model output");
  }
  const best = logits.indexOf(Math.max(...logits));
  const relative = logits.map(value => Math.exp(value - logits[best]));
  const score = 1 / relative.reduce((sum, value) => sum + value, 0);
  return score >= classThreshold ? { label: CLASSES[best], score } : null;
}
