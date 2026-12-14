import path from "node:path";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

export const scannerManifest = JSON.stringify(Object.fromEntries([
      "models/potato_presence.onnx", "models/potato_object_clip.onnx", "models/potato_variety_pair.onnx",
      "models/alusathi_tuber_binary.onnx", "models/potato_leaf.onnx", "models/potato_leaf_disease.onnx", "models/potato_variety.onnx",
      "models/potato_leaf.json", "models/potato_variety.json",
      "ort-wasm-simd-threaded.wasm", "ort-wasm-simd-threaded.mjs",
    ].map(file => {
      const sha256 = createHash("sha256").update(readFileSync(path.resolve(process.cwd(), "public", file))).digest("hex");
      return [path.basename(file), { url: `/${file}?v=${sha256}`, sha256 }];
    })));
