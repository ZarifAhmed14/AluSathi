import * as ort from "onnxruntime-web/wasm";
import anchors from "./potato-object-anchors.json";
import { loadModel, modelAssets } from "./model-assets";
import { presenceDecision, scanPolicy } from "./scan-policy";

export type PotatoDetection = {
  decision: "accepted" | "rejected" | "uncertain";
  potatoSimilarity: number;
  otherSimilarity: number;
  otherLabel: string;
  legacyScore: number | null;
};

let sessionPromise: Promise<ort.InferenceSession> | null = null;

async function imageTensor(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    if (Math.min(bitmap.width, bitmap.height) < 128 || Math.max(bitmap.width, bitmap.height) > 8000) {
      throw new Error("Image dimensions are out of range");
    }
    // CLIP: resize the short side, then centre crop. Existing classifiers keep their own preprocessing.
    const scale = 224 / Math.min(bitmap.width, bitmap.height);
    const resized = document.createElement("canvas");
    resized.width = Math.floor(bitmap.width * scale);
    resized.height = Math.floor(bitmap.height * scale);
    const resizeContext = resized.getContext("2d");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 224;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!resizeContext || !context) throw new Error("Image processing is unavailable");
    resizeContext.fillStyle = "white";
    resizeContext.fillRect(0, 0, resized.width, resized.height);
    resizeContext.imageSmoothingQuality = "high";
    resizeContext.drawImage(bitmap, 0, 0, resized.width, resized.height);
    context.drawImage(resized, Math.round((resized.width - 224) / 2), Math.round((resized.height - 224) / 2), 224, 224, 0, 0, 224, 224);
    const rgba = context.getImageData(0, 0, 224, 224).data;
    const pixels = new Float32Array(3 * 224 * 224);
    const mean = [0.48145466, 0.4578275, 0.40821073];
    const std = [0.26862954, 0.26130258, 0.27577711];
    for (let i = 0; i < 224 * 224; i++) {
      for (let c = 0; c < 3; c++) pixels[c * 224 * 224 + i] = (rgba[i * 4 + c] / 255 - mean[c]) / std[c];
    }
    return new ort.Tensor("float32", pixels, [1, 3, 224, 224]);
  } finally { bitmap.close(); }
}

export function prepareDetector(signal?: AbortSignal) {
  if (modelAssets["potato_object_clip.onnx"].sha256 !== anchors.visionSha256) {
    throw new Error("Object model does not match its text references");
  }
  if (!sessionPromise) sessionPromise = loadModel("potato_object_clip.onnx", signal)
    .catch(error => { sessionPromise = null; throw error; });
  return sessionPromise;
}

export async function detectPotato(file: File): Promise<PotatoDetection> {
  const [session, tensor] = await Promise.all([prepareDetector(), imageTensor(file)]);
  const output = await session.run({ [session.inputNames[0]]: tensor });
  const vector = Array.from(output[session.outputNames[0]].data, Number);
  const norm = Math.hypot(...vector);
  if (vector.length !== 512 || !Number.isFinite(norm) || norm === 0) throw new Error("Invalid object model output");
  const similarities = anchors.embeddings.map(reference => reference.reduce((sum, value, i) => sum + value * vector[i] / norm, 0));
  const potatoSimilarity = Math.max(...similarities.filter((_, i) => anchors.classIds[i] === "potato"));
  const otherSimilarity = Math.max(...similarities.filter((_, i) => anchors.classIds[i] !== "potato"));
  const otherLabel = anchors.classIds[similarities.findIndex((value, i) => value === otherSimilarity && anchors.classIds[i] !== "potato")];
  const result: PotatoDetection = { decision: "uncertain", potatoSimilarity, otherSimilarity, otherLabel, legacyScore: null };
  const { minimumSimilarity, acceptMargin, rejectMargin } = scanPolicy.object;
  const margin = potatoSimilarity - otherSimilarity;
  // Similarities and margins are decision rules, not calibrated confidence percentages.
  if (otherSimilarity >= minimumSimilarity && margin <= -rejectMargin) return { ...result, decision: "rejected" };
  if (potatoSimilarity >= minimumSimilarity && margin >= acceptMargin) return { ...result, decision: "accepted" };
  const { potatoPresenceScore } = await import("./potato-presence-model");
  result.legacyScore = await potatoPresenceScore(file);
  const legacy = presenceDecision(result.legacyScore);
  // A strong legacy score cannot overrule an apple/onion (or other object) match.
  if (potatoSimilarity >= minimumSimilarity && margin >= 0 && legacy === "accepted") result.decision = "accepted";
  else if (otherSimilarity >= minimumSimilarity && margin < 0 && legacy === "rejected") result.decision = "rejected";
  return result;
}
