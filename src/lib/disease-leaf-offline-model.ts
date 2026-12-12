import * as ort from "onnxruntime-web/wasm";
import type { DiseaseResult } from "@/lib/disease-api";
import { loadModel, modelAssets } from "@/lib/model-assets";
import { probabilities, scanPolicy } from "@/lib/scan-policy";

const classes = ["early_blight", "healthy", "late_blight"] as const;
let sessionPromise: Promise<ort.InferenceSession> | null = null;

export async function scanPotatoLeafOffline(file: File): Promise<DiseaseResult> {
  const bitmap = await createImageBitmap(file);
  let tensor: ort.Tensor;
  try {
    // Match this model's existing Resize(256), CenterCrop(224), ImageNet normalisation.
    const scale = 256 / Math.min(bitmap.width, bitmap.height);
    const width = Math.floor(bitmap.width * scale), height = Math.floor(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Image processing is unavailable");
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    const rgba = context.getImageData(Math.round((width - 224) / 2), Math.round((height - 224) / 2), 224, 224).data;
    const data = new Float32Array(3 * 224 * 224);
    const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
    for (let i = 0; i < 224 * 224; i++) for (let c = 0; c < 3; c++) data[c * 224 * 224 + i] = (rgba[i * 4 + c] / 255 - mean[c]) / std[c];
    tensor = new ort.Tensor("float32", data, [1, 3, 224, 224]);
  } finally { bitmap.close(); }
  if (!sessionPromise) sessionPromise = loadModel("potato_leaf_disease.onnx").catch(error => { sessionPromise = null; throw error; });
  const session = await sessionPromise;
  const output = await session.run({ [session.inputNames[0]]: tensor });
  const logits = Array.from(output[session.outputNames[0]].data, Number);
  if (logits.length !== classes.length) throw new Error("Invalid leaf model output");
  const settings = scanPolicy.leaf;
  const scores = probabilities(logits, settings.calibration, modelAssets["potato_leaf_disease.onnx"].sha256);
  const ordered = [...scores].sort((a, b) => b - a);
  const rejection_reasons: string[] = [];
  if (!settings.fieldValidated) rejection_reasons.push("field_validation_pending");
  if (!settings.calibration) rejection_reasons.push("calibration_pending");
  if (ordered[0] < settings.minimumScore) rejection_reasons.push("low_confidence");
  if (ordered[0] - ordered[1] < settings.minimumMargin) rejection_reasons.push("close_competing_predictions");
  const label = rejection_reasons.length ? "unknown" : classes[scores.indexOf(ordered[0])];
  const labels = {
    unknown: { bn: "অনিশ্চিত ফলাফল", en: "Uncertain result" },
    early_blight: { bn: "আগাম ধসার লক্ষণ থাকতে পারে", en: "Possible early blight signs" },
    late_blight: { bn: "নাবি ধসার লক্ষণ থাকতে পারে", en: "Possible late blight signs" },
    healthy: { bn: "সমর্থিত ধসার লক্ষণ পাওয়া যায়নি", en: "No supported blight pattern" },
  };
  return {
    label, labels: labels[label], confidence: rejection_reasons.length ? 0 : ordered[0],
    probabilities: rejection_reasons.length ? {} : Object.fromEntries(classes.map((name, i) => [name, scores[i]])),
    quality_warning: false, quality: { brightness: 0, contrast: 0, issues: [] }, rejection_reasons,
    field_validated: settings.fieldValidated, needs_expert_review: true, inference_mode: "offline",
    next_steps: { bn: ["ওষুধ ব্যবহারের আগে কৃষি বিশেষজ্ঞের পরামর্শ নিন।"], en: ["Ask an agriculture expert before choosing treatment."] },
    model_scope: "PlantVillage research model; independent field validation and calibration are pending.",
    treatment_status: "Expert review before treatment",
  };
}
