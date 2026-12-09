import * as ort from "onnxruntime-web/wasm";
import { loadModel, modelAssets } from "@/lib/model-assets";
import { scanPolicy, probabilities } from "@/lib/scan-policy";
import { potatoImageTensor } from "@/lib/potato-image";

const CLASSES = ["diamant", "asterix"] as const;
let sessionPromise: Promise<ort.InferenceSession | null> | null = null;

async function getSession() {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const response = await fetch("/models/potato_variety_pair.json");
      if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) return null;
      const metadata = await response.json();
      if (metadata.model !== "potato_variety_pair.onnx" ||
          JSON.stringify(metadata.classes) !== JSON.stringify(CLASSES)) {
        throw new Error("Invalid variety model manifest");
      }
      return loadModel("potato_variety_pair.onnx");
    })().catch(error => {
      sessionPromise = null;
      throw error;
    });
  }
  return sessionPromise;
}

export async function scanPotatoVarietyOffline(file: File, potatoDetected: boolean): Promise<{ label: typeof CLASSES[number]; score: number } | null> {
  if (!potatoDetected) return null;
  const session = await getSession();
  if (!session) return null;
  const output = await session.run({ [session.inputNames[0]]: await potatoImageTensor(file) });
  const logits = Array.from(output[session.outputNames[0]].data, Number);
  if (logits.length !== CLASSES.length || logits.some(value => !Number.isFinite(value))) {
    throw new Error("Invalid variety model output");
  }
  const best = logits.indexOf(Math.max(...logits));
  const scores = probabilities(logits, scanPolicy.variety.calibration, modelAssets["potato_variety_pair.onnx"].sha256);
  return { label: CLASSES[best], score: scores[best] };
}
