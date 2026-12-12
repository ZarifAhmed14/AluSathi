from __future__ import annotations

import asyncio
import io
import json
import os
import time
from collections import defaultdict, deque
from pathlib import Path

import torch
from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse
from PIL import Image, UnidentifiedImageError
from torchvision import models, transforms

from ml.inference_policy import CONFIDENCE_THRESHOLD, MARGIN_THRESHOLD, image_quality, should_reject
from ml.tuber import inspect_tubers
from ml.scan_policy import POLICY, probabilities as calibrated_probabilities
from hashlib import sha256
from ml.auth import router as auth_router
from ml.marketplace import router as marketplace_router
from ml.agent03_api import router as agent03_router


MODEL_PATH = Path(os.getenv("ALUSATHI_MODEL", "ml/artifacts/potato_mobilenet_v3.pt"))
MODEL_METADATA_PATH = Path(os.getenv("ALUSATHI_MODEL_METADATA", "ml/artifacts/potato_mobilenet_v3.metrics.json"))
REGIONAL_EVALUATION_PATH = Path(os.getenv("ALUSATHI_REGIONAL_EVALUATION", "ml/artifacts/regional_evaluation.json"))
MODEL_VERSION = os.getenv("ALUSATHI_MODEL_VERSION", "plantvillage-mobilenet-v3-2026.1")
FIELD_VALIDATED = os.getenv("ALUSATHI_FIELD_VALIDATED", "false").lower() == "true"
MAX_UPLOAD_BYTES = 8 * 1024 * 1024
ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp"}
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
inference_slots = asyncio.Semaphore(2)
request_times: dict[str, deque[float]] = defaultdict(deque)
LABELS = {
    "early_blight": {"en": "Early blight", "bn": "আগাম ধসা রোগ"},
    "healthy": {"en": "No supported blight pattern", "bn": "সমর্থিত ধসার লক্ষণ পাওয়া যায়নি"},
    "late_blight": {"en": "Late blight", "bn": "নাবি ধসা রোগ"},
    "unknown": {"en": "Uncertain result", "bn": "অনিশ্চিত ফলাফল"},
}
NEXT_STEPS = {
    "early_blight": {
        "en": ["Mark the leaf with visible spots.", "Do not water over the leaves. Watch nearby plants for 48 hours.", "Before using chemicals, call 16123 or ask an agriculture officer."],
        "bn": ["দাগওয়ালা পাতাটি চিহ্ন দিয়ে রাখুন।", "পাতার উপর পানি দেবেন না; পাশের গাছগুলো ৪৮ ঘণ্টা দেখুন।", "ওষুধ দেওয়ার আগে ১৬১২৩-এ কল করুন বা কৃষি কর্মকর্তাকে জিজ্ঞেস করুন।"],
    },
    "late_blight": {
        "en": ["Do not carry wet leaves or plants to another field.", "Open blocked drains and take photos of nearby plants.", "Before using chemicals, call 16123 or ask an agriculture officer."],
        "bn": ["ভেজা পাতা বা গাছ অন্য জমিতে নেবেন না।", "জমির পানি বের হওয়ার পথ খুলে দিন এবং পাশের গাছের ছবি তুলুন।", "ওষুধ দেওয়ার আগে ১৬১২৩-এ কল করুন বা কৃষি কর্মকর্তাকে জিজ্ঞেস করুন।"],
    },
    "healthy": {
        "en": ["This photo shows no clear signs of early or late blight.", "Check the same field places again next week.", "If marks spread or plants weaken, call 16123. You can also ask an agriculture officer."],
        "bn": ["এই ছবিতে আগাম বা নাবি ধসার পরিষ্কার চিহ্ন পাওয়া যায়নি।", "আগামী সপ্তাহে জমির একই জায়গাগুলো আবার দেখুন।", "দাগ ছড়ালে বা গাছ দুর্বল হলে ১৬১২৩-এ কল করুন বা কৃষি কর্মকর্তাকে জানান।"],
    },
    "unknown": {
        "en": ["Take 2 clear close-up photos again in daylight.", "Photograph both sides of the same leaf.", "Do not use a chemical based on this result. Call 16123 or ask an agriculture officer."],
        "bn": ["দিনের আলোতে কাছ থেকে দুটি পরিষ্কার ছবি তুলুন।", "একই পাতার দুই পাশের ছবি দিন।", "এই ফল দেখে ওষুধ দেবেন না; ১৬১২৩-এ কল করুন বা কৃষি কর্মকর্তাকে জিজ্ঞেস করুন।"],
    },
}

app = FastAPI(title="AluSathi demo disease API", version="0.1.0", docs_url=None, redoc_url=None)
app.include_router(auth_router)
app.include_router(marketplace_router)
app.include_router(agent03_router)
device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
model = None
class_names: list[str] = []
model_metadata: dict = {}
regional_evaluation: dict = {}
preprocess = transforms.Compose([
    transforms.Resize(256),
    transforms.CenterCrop(224),
    transforms.ToTensor(),
    transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
])


def load_model() -> None:
    global model, class_names, model_metadata, regional_evaluation
    if not MODEL_PATH.exists():
        return
    checkpoint = torch.load(MODEL_PATH, map_location=device, weights_only=True)
    class_names = checkpoint["class_names"]
    loaded = models.mobilenet_v3_small(weights=None)
    loaded.classifier[3] = torch.nn.Linear(loaded.classifier[3].in_features, len(class_names))
    loaded.load_state_dict(checkpoint["state_dict"])
    loaded.eval().to(device)
    model = loaded
    if MODEL_METADATA_PATH.exists():
        with MODEL_METADATA_PATH.open("r", encoding="utf-8") as metadata_file:
            model_metadata = json.load(metadata_file)
    if REGIONAL_EVALUATION_PATH.exists():
        with REGIONAL_EVALUATION_PATH.open("r", encoding="utf-8") as evaluation_file:
            regional_evaluation = json.load(evaluation_file)


@app.middleware("http")
async def security_headers(request, call_next):
    response = await call_next(request)
    refresh = getattr(request.state, "market_refresh_token", None)
    if refresh:
        response.set_cookie("alusathi_refresh", refresh, httponly=True, secure=request.url.scheme == "https" or request.headers.get("origin", "").startswith("https://"), samesite="strict", path="/api", max_age=30*86400)
    response.headers.update({
        "Cache-Control": "no-store",
        "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Permissions-Policy": "camera=(self), microphone=(), geolocation=()",
        "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    })
    return response


@app.exception_handler(Exception)
async def safe_error(_, __):
    return JSONResponse(status_code=500, content={"detail": "We could not check this photo. Please try another photo."})


@app.get("/health")
def health() -> dict:
    return {
        "status": "ready" if model is not None else "model_missing",
        "device": str(device),
        "model": MODEL_PATH.name,
        "model_version": MODEL_VERSION,
        "classes": class_names,
        "test_accuracy": model_metadata.get("test", {}).get("accuracy"),
        "controlled_test_accuracy": model_metadata.get("test", {}).get("accuracy"),
        "regional_test_accuracy": regional_evaluation.get("raw", {}).get("accuracy"),
        "regional_test_images": regional_evaluation.get("images"),
        "field_validated": FIELD_VALIDATED,
        "demo_only": True,
    }


@app.post("/disease/predict")
async def predict(request: Request, file: UploadFile = File(...)) -> dict:
    if model is None:
        raise HTTPException(503, "The disease photo check is not available now. Please try again later.")
    client = request.client.host if request.client else "unknown"
    now = time.monotonic()
    recent = request_times[client]
    while recent and recent[0] < now - 60:
        recent.popleft()
    if len(recent) >= 20:
        raise HTTPException(429, "Too many photo checks. Please wait 1 minute.")
    recent.append(now)
    if file.content_type not in ALLOWED_TYPES:
        raise HTTPException(415, "Add a JPG, PNG or WebP photo.")
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "Choose a photo up to 8 MB.")
    try:
        with Image.open(io.BytesIO(content)) as source:
            if source.format not in ALLOWED_FORMATS:
                raise HTTPException(400, "This file is not an allowed photo type. Choose a JPG, PNG or WebP photo.")
            if min(source.size) < 128 or max(source.size) > 8000:
                raise HTTPException(400, "Use a photo between 128 and 8,000 pixels wide and tall.")
            source.verify()
        with Image.open(io.BytesIO(content)) as source:
            image = source.convert("RGB")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise HTTPException(400, "We could not safely open this photo. Please choose another photo.")
    quality = image_quality(image)
    quality_warning = bool(quality["issues"])

    async with inference_slots:
        with torch.inference_mode():
            logits = model(preprocess(image).unsqueeze(0).to(device))[0].cpu().tolist()
            calibration = POLICY["leaf"].get("serverCalibration")
            model_hash = sha256(MODEL_PATH.read_bytes()).hexdigest()
            probabilities = torch.tensor(calibrated_probabilities(logits, calibration, model_hash))
    sorted_values, sorted_indexes = torch.sort(probabilities, descending=True)
    confidence = float(sorted_values[0])
    margin = float(sorted_values[0] - sorted_values[1])
    predicted = class_names[int(sorted_indexes[0])]
    rejection_reasons = list(quality["issues"])
    if confidence < CONFIDENCE_THRESHOLD:
        rejection_reasons.append("low_confidence")
    if margin < MARGIN_THRESHOLD:
        rejection_reasons.append("close_competing_predictions")
    if not FIELD_VALIDATED:
        rejection_reasons.append("field_validation_pending")
    if not calibration:
        rejection_reasons.append("calibration_pending")
    uncertain = should_reject(confidence, margin, quality["issues"]) or not FIELD_VALIDATED or not calibration
    label = "unknown" if uncertain else predicted

    return {
        "label": label,
        "labels": LABELS[label],
        "confidence": 0.0 if uncertain else round(confidence, 4),
        "quality_warning": quality_warning,
        "quality": quality,
        "rejection_reasons": rejection_reasons,
        "field_validated": FIELD_VALIDATED,
        # Demo data has field-domain and false-negative risk, so every result stays advisory.
        "needs_expert_review": True,
        "probabilities": {} if uncertain else {class_names[index]: round(float(probabilities[index]), 4) for index in range(len(class_names))},
        "next_steps": NEXT_STEPS[label],
        "model_scope": "This research model was trained using PlantVillage. Regional tests did not meet the standard for field use.",
        "treatment_status": "This is photo-check guidance only. Ask an agriculture expert before choosing chemicals.",
    }


@app.post("/tuber/inspect")
async def tuber_inspection(request: Request, file: UploadFile = File(...)) -> dict:
    client = request.client.host if request.client else "unknown"
    recent = request_times[client]
    now = time.monotonic()
    while recent and recent[0] < now - 60:
        recent.popleft()
    if len(recent) >= 20:
        raise HTTPException(429, "Please wait one minute.")
    recent.append(now)
    if file.content_type not in ALLOWED_TYPES:
        raise HTTPException(415, "Add a JPG, PNG or WebP photo.")
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "Choose a photo up to 8 MB.")
    async with inference_slots:
        try:
            with Image.open(io.BytesIO(content)) as image:
                if image.format not in ALLOWED_FORMATS or min(image.size) < 128 or max(image.size) > 8000:
                    raise HTTPException(400, "Choose a photo that opens, between 128 and 8,000 pixels wide and tall.")
                image.verify()
            with Image.open(io.BytesIO(content)) as image:
                return await asyncio.to_thread(inspect_tubers, image)
        except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
            raise HTTPException(400, "We could not safely open this photo. Please choose another photo.")


load_model()
