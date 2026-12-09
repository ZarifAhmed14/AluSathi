"""Create lossless WOFF2 copies of the bundled TTF fonts; --check verifies parity.

One-time authoring tool: Python fonttools[woff] is required, not the app build.
Original fonts and their licences remain available for fallback/older clients.
"""
import argparse
from pathlib import Path

from fontTools.pens.recordingPen import RecordingPen
from fontTools.ttLib import TTFont


def verify(source, compressed):
    with TTFont(source) as original, TTFont(compressed) as packed:
        assert original.getGlyphOrder() == packed.getGlyphOrder(), source.name
        assert original.getBestCmap() == packed.getBestCmap(), source.name
        # WOFF2 reconstructs glyph/offset/checksum tables; other tables stay exact.
        for table in original.keys():
            if table not in {"GlyphOrder", "head", "loca", "glyf"}:
                assert original.getTableData(table) == packed.getTableData(table), (source.name, table)
        for key in original["head"].__dict__:
            if key not in {"checkSumAdjustment", "indexToLocFormat", "flags"}:
                assert getattr(original["head"], key) == getattr(packed["head"], key), (source.name, key)
        assert original["head"].flags | (1 << 11) == packed["head"].flags | (1 << 11), source.name
        # Preserve outlines, hinting, composites and all glyphs, including Bangla.
        a, b = original.getGlyphSet(), packed.getGlyphSet()
        for name in original.getGlyphOrder():
            left, right = RecordingPen(), RecordingPen()
            a[name].draw(left)
            b[name].draw(right)
            assert left.value == right.value, (source.name, name)
            old, new = original["glyf"][name], packed["glyf"][name]
            assert getattr(old, "program", None) == getattr(new, "program", None), (source.name, name, "hinting")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    fonts = Path(__file__).resolve().parents[1] / "public" / "fonts"
    sources = sorted(fonts.glob("*.ttf"))
    assert sources, "No bundled TTF fonts found"
    original_bytes = compressed_bytes = 0
    for source in sources:
        output = source.with_suffix(".woff2")
        if not args.check:
            with TTFont(source, recalcTimestamp=False) as font:
                font.flavor = "woff2"
                font.save(output)
        verify(source, output)
        original_bytes += source.stat().st_size
        compressed_bytes += output.stat().st_size
    print(f"PASS: {len(sources)} fonts retain glyphs, outlines, hinting, metrics and layout tables. "
          f"{original_bytes:,} TTF bytes -> {compressed_bytes:,} WOFF2 bytes.")


if __name__ == "__main__":
    main()
