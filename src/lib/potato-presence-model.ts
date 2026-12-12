import * as ort from "onnxruntime-web/wasm";
import { loadModel, modelAssets } from "@/lib/model-assets";
import { scanPolicy, probabilities } from "@/lib/scan-policy";
import { potatoImageTensor } from "@/lib/potato-image";

export const POTATO_MATCH_SCORE = scanPolicy.presence.accept;

let sessionPromise: Promise<ort.InferenceSession> | null = null;

function getSession() {
  if (!sessionPromise) {
    sessionPromise = loadModel("potato_presence.onnx")
      .catch(error => { sessionPromise = null; throw error; });
  }
  return sessionPromise;
}

export async function potatoPresenceScore(file: File) {
  const [session, tensor] = await Promise.all([getSession(), potatoImageTensor(file)]);
  const output = await session.run({ [session.inputNames[0]]: tensor });
  const logits = Array.from(output[session.outputNames[0]].data, Number);
  if (logits.length !== 2 || logits.some(value => !Number.isFinite(value))) {
    throw new Error("Invalid potato presence model output");
  }
  return probabilities(logits, scanPolicy.presence.calibration, modelAssets["potato_presence.onnx"].sha256)[1];
}
