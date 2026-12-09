"""Generate lighter page artwork. Run from the repository root with Pillow installed."""
from pathlib import Path
from PIL import Image, ImageSequence

root = Path("public")
stills = [
    "alusathi-photo-banner-v2.png",
    "banners/farmer-season-breeze/banner-still.png",
    "banners/season-calendar-warm-field.png",
    "marketplace/banners/buyer-market-living-v1/banner-still.png",
    "marketplace/banners/buyer-market-living-v1/clean-background.png",
    "marketplace/banners/buyer-market-living-v1/worker-background.png",
    "marketplace/banners/buyer-offers-calculating-v1/banner-still.png",
    "marketplace/banners/buyer-offers-calculating-v1/green-canopy-background.png",
    "marketplace/banners/buyer-offers-calculating-v1/hand-background.png",
    "marketplace/banners/buyer-offers-calculating-v1/cloth-background.png",
    "marketplace/banners/buyer-transport-breeze-v1/banner-still.png",
    "marketplace/banners/buyer-purchases-street-v1/banner.png",
    "marketplace/banners/online-price-illustration.png",
    "marketplace/banners/market-price-illustration.png",
    "season-guide/growing-advice-photos.png",
    "season-guide/seed-spacing-fertiliser-photos.png",
    *[f"life-cycle/growth-{name}.png" for name in ["soil-clean", "seed", "preflower", "foliage"]],
]
for name in stills:
    source = root / name
    image = Image.open(source).convert("RGBA")
    # Canvas/SVG animation layers use the original pixel coordinates.
    if "/banners/buyer-" not in name:
        image.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
    target = source.with_name(source.stem + "-fast.webp")
    image.save(target, "WEBP", quality=80, method=6)
    print(f"{name}: {source.stat().st_size} -> {target.stat().st_size}")

for name in ["banners/farmer-season-breeze/farmer-weather-breeze.webp", "marketplace/banners/buyer-transport-breeze-v1/buyer-transport-breeze.webp"]:
    source = root / name
    frames, durations = [], []
    with Image.open(source) as animation:
        for frame in ImageSequence.Iterator(animation):
            frame.load()
            durations.append(frame.info.get("duration", 100))
            frames.append(frame.convert("RGB").resize((1280, 179), Image.Resampling.LANCZOS))
    target = source.with_name(source.stem + "-fast.webp")
    frames[0].save(target, "WEBP", save_all=True, append_images=frames[1:], duration=durations, loop=0, quality=65, method=4)
    print(f"{name}: {source.stat().st_size} -> {target.stat().st_size}")
