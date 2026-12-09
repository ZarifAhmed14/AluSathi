import * as ort from "onnxruntime-web/wasm";
import { potatoImageTensor } from "@/lib/potato-image";
import { SCAN_MODEL_VERSIONS } from "@/lib/photo-check";

let sessionPromise: Promise<{ session: ort.InferenceSession; threshold: number }> | null = null;

function getSession() {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      const response = await fetch(`/models/potato_leaf.json?v=${SCAN_MODEL_VERSIONS.leaf}`);
      if (!response.ok) throw new Error("Leaf model metadata unavailable");
      const metadata = await response.json();
      if (metadata.model !== "potato_leaf.onnx" || JSON.stringify(metadata.classes) !== '["other_plant","potato_plant"]' ||
          !Number.isFinite(metadata.threshold) || metadata.threshold < .5 || metadata.threshold >= 1) throw new Error("Invalid leaf metadata");
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmPaths = "/";
      const session = await ort.InferenceSession.create(`/models/potato_leaf.onnx?v=${SCAN_MODEL_VERSIONS.leaf}`, { executionProviders: ["wasm"] });
      return { session, threshold: metadata.threshold as number };
    })().catch(error => { sessionPromise = null; throw error; });
  }
  return sessionPromise;
}

export async function scanPotatoLeafOffline(file: File) {
  const { session, threshold } = await getSession();
  const output = await session.run({ [session.inputNames[0]]: await potatoImageTensor(file) });
  const logits = Array.from(output[session.outputNames[0]].data, Number);
  if (logits.length !== 2 || logits.some(value => !Number.isFinite(value))) throw new Error("Invalid leaf model output");
  const score = 1 / (1 + Math.exp(logits[0] - logits[1]));
  const label: "potato_plant" | "other_plant" | "uncertain" = score >= threshold ? "potato_plant" : score <= 1 - threshold ? "other_plant" : "uncertain";
  return { label, score };
}
