#!/usr/bin/env python3
"""Compress game cover images for the Jogos store (JPG/JPEG recommended; PNG supported).

Usage:
    python tools/compress_covers.py cover.png cover.jpg -o covers_web
    python tools/compress_covers.py renders/ -o covers_web
    python tools/compress_covers.py cover.png            # writes cover.min.png beside it
    python tools/compress_covers.py cover.png --max-mb 2 --jpeg-quality 85

What it does:
- JPEG: strips metadata, re-encodes progressive + optimized Huffman (4:2:0), quality starts at
  --jpeg-quality (default 85) and is lowered only when needed to fit --max-mb.
- PNG: strips metadata and losslessly optimizes; unless --lossless, also tries 256-color smart
  quantization. Uses libimagequant (pip install imagequant - the pngquant engine TinyPNG uses) when
  available, otherwise Pillow's quantizer. Quantized output must pass --min-psnr.
- Never resizes or enlarges; keeps the original when it is already smaller; never overwrites the
  source file. Default limit is 2 MB (2,000,000 bytes, conservative for the platform's 2 MB cap).

Requires: Pillow (`pip install pillow`). Optional (recommended for PNG): `pip install imagequant`.
Exit code: 0 = every output is within the limit; 1 = a file failed or is still over the limit.
"""
from __future__ import annotations

import argparse
import io
import math
import sys
from pathlib import Path

try:
    from PIL import Image, ImageChops, ImageOps, ImageStat
except ImportError:
    sys.exit("Pillow is required: pip install pillow")

try:
    import imagequant  # type: ignore
except Exception:  # optional dependency
    imagequant = None

EXTS = {".jpg", ".jpeg", ".png"}
PNG_MODES = {"1", "L", "LA", "P", "RGB", "RGBA"}


def _load(path: Path):
    with Image.open(path) as opened:
        opened.load()
        im = ImageOps.exif_transpose(opened)
        icc = opened.info.get("icc_profile")
        return im.copy(), icc


def _has_alpha(im: Image.Image) -> bool:
    return "A" in im.getbands() or (im.mode == "P" and "transparency" in im.info)


def _fmt(n: int) -> str:
    if n >= 1_000_000:
        return f"{n / 1_000_000:.2f} MB"
    return f"{n / 1024:.1f} KB"


def _psnr_rgb(a: Image.Image, b: Image.Image) -> float:
    stat = ImageStat.Stat(ImageChops.difference(a, b))
    mse = sum(v * v for v in stat.rms) / len(stat.rms)
    if mse <= 0:
        return 99.0
    return 10.0 * math.log10((255.0 * 255.0) / mse)


def _composite(rgba: Image.Image, color: tuple[int, int, int]) -> Image.Image:
    bg = Image.new("RGB", rgba.size, color)
    bg.paste(rgba, mask=rgba.getchannel("A"))
    return bg


def _psnr(a: Image.Image, b: Image.Image) -> float:
    if a.size != b.size:
        return 0.0
    if not (_has_alpha(a) or _has_alpha(b)):
        return _psnr_rgb(a.convert("RGB"), b.convert("RGB"))
    # Ignore meaningless RGB under fully transparent pixels; compare what is actually visible over
    # light and dark backgrounds.
    a_rgba, b_rgba = a.convert("RGBA"), b.convert("RGBA")
    scores = []
    for color in ((255, 255, 255), (0, 0, 0)):
        scores.append(_psnr_rgb(_composite(a_rgba, color), _composite(b_rgba, color)))
    return min(scores)


def _png_bytes(im: Image.Image, icc: bytes | None) -> bytes:
    buf = io.BytesIO()
    kwargs = {"format": "PNG", "optimize": True, "compress_level": 9}
    if icc:
        kwargs["icc_profile"] = icc
    im.save(buf, **kwargs)
    return buf.getvalue()


def _jpeg_bytes(im: Image.Image, quality: int, icc: bytes | None) -> bytes:
    buf = io.BytesIO()
    kwargs = {
        "format": "JPEG",
        "quality": quality,
        "optimize": True,
        "progressive": True,
        "subsampling": 2,  # 4:2:0, same chroma layout TinyPNG uses
    }
    if icc:
        kwargs["icc_profile"] = icc
    im.save(buf, **kwargs)
    return buf.getvalue()


def _flatten_rgb(im: Image.Image) -> Image.Image:
    if im.mode == "RGB":
        return im
    if _has_alpha(im):
        rgba = im.convert("RGBA")
        bg = Image.new("RGB", rgba.size, (255, 255, 255))
        bg.paste(rgba, mask=rgba.getchannel("A"))
        return bg
    return im.convert("RGB")


def _png_source(im: Image.Image) -> Image.Image:
    if im.mode in PNG_MODES:
        return im
    return im.convert("RGBA" if _has_alpha(im) else "RGB")


def _quantize_png(im: Image.Image, colors: int, use_imagequant: bool):
    """Return (P-mode image, engine name)."""
    if use_imagequant and imagequant is not None:
        try:
            rgba = im.convert("RGBA")
            q = imagequant.quantize_pil_image(
                rgba, dithering_level=1.0, max_colors=colors,
                min_quality=65, max_quality=95,
            )
            return q, "libimagequant"
        except Exception:
            pass  # fall back to Pillow
    rgba_or_rgb = im.convert("RGBA" if _has_alpha(im) else "RGB")
    q = rgba_or_rgb.quantize(
        colors=colors,
        method=Image.Quantize.FASTOCTREE,
        dither=Image.Dither.FLOYDSTEINBERG,
    )
    return q, "pillow"


def compress_png(src: Path, data: bytes, max_bytes: int, args):
    im, icc = _load(src)
    source = _png_source(im)
    lossless = _png_bytes(source, icc)
    best, detail = lossless, "lossless"

    if not args.lossless and args.png_colors >= 2:
        q, engine = _quantize_png(im, args.png_colors, not args.no_imagequant)
        qbytes = _png_bytes(q, icc)
        psnr = _psnr(im, q)
        note = f"palette {args.png_colors}c {engine}, PSNR {psnr:.1f} dB"
        if psnr >= args.min_psnr and len(qbytes) < len(best):
            best, detail = qbytes, note
        elif len(lossless) > max_bytes and len(qbytes) < len(lossless):
            best = qbytes
            detail = f"{note} (below {args.min_psnr:g} dB threshold, kept to fit limit)"

    if len(data) <= len(best):
        best, detail = data, "original (already smaller)"
    return best, detail


def compress_jpeg(src: Path, data: bytes, max_bytes: int, args):
    im, icc = _load(src)
    rgb = _flatten_rgb(im)
    target = max(10, min(100, args.jpeg_quality))

    encoded = _jpeg_bytes(rgb, target, icc)
    used_q = target
    if len(encoded) > max_bytes:
        lo, hi, found = 10, target - 1, None
        while lo <= hi:
            mid = (lo + hi) // 2
            candidate = _jpeg_bytes(rgb, mid, icc)
            if len(candidate) <= max_bytes:
                found, hi = (candidate, mid), mid + 1
            else:
                lo = mid + 1
        if found:
            encoded, used_q = found
        else:
            encoded, used_q = _jpeg_bytes(rgb, 10, icc), 10

    detail = f"jpeg quality {used_q}, progressive 4:2:0"
    if used_q < target:
        detail += f" (reduced from {target} to fit)"
    if len(data) <= len(encoded):
        encoded, detail = data, "original (already smaller)"
    return encoded, detail


def _collect(inputs, out_dir: Path | None):
    jobs = []
    out_resolved = out_dir.resolve() if out_dir else None
    for raw in inputs:
        p = Path(raw)
        if p.is_file():
            if p.suffix.lower() in EXTS:
                jobs.append((p, Path(p.name)))
            else:
                print(f"[SKIP] {p}: unsupported extension")
        elif p.is_dir():
            for f in sorted(p.rglob("*")):
                if not f.is_file() or f.suffix.lower() not in EXTS:
                    continue
                if out_resolved:
                    try:
                        f.resolve().relative_to(out_resolved)
                        continue
                    except ValueError:
                        pass
                jobs.append((f, f.relative_to(p)))
        else:
            print(f"[ERROR] not found: {p}")
            jobs.append((p, None))
    return jobs


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        description="Compress Jogos store cover images (JPG/JPEG recommended) to <= 2 MB.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("inputs", nargs="+", help="Image files or directories (recursive).")
    parser.add_argument("-o", "--out-dir", type=Path,
                        help="Output directory (default: <name>.min.<ext> next to each input).")
    parser.add_argument("--max-mb", type=float, default=2.0,
                        help="Size limit in MB (decimal, default 2.0).")
    parser.add_argument("--jpeg-quality", type=int, default=85,
                        help="Start JPEG quality (default 85; lowered automatically to fit).")
    parser.add_argument("--png-colors", type=int, default=256,
                        help="Max palette colors for PNG smart quantization (default 256).")
    parser.add_argument("--min-psnr", type=float, default=32.0,
                        help="Minimum PSNR for PNG quantization (default 32 dB).")
    parser.add_argument("--lossless", action="store_true",
                        help="PNG: lossless optimization only (skip palette quantization).")
    parser.add_argument("--no-imagequant", action="store_true",
                        help="Use Pillow quantization even when libimagequant is installed.")
    parser.add_argument("--force", action="store_true", help="Overwrite existing outputs.")
    args = parser.parse_args(argv)

    if args.max_mb <= 0:
        parser.error("--max-mb must be > 0")
    max_bytes = int(args.max_mb * 1_000_000)
    jobs = _collect(args.inputs, args.out_dir)
    if not jobs:
        print("No JPG/JPEG/PNG files found.")
        return 1

    failures = 0
    for src, rel in jobs:
        if rel is None:
            failures += 1
            continue
        if args.out_dir:
            out = args.out_dir / rel
        else:
            out = src.with_name(f"{src.stem}.min{src.suffix}")

        if out.exists() and out.resolve() == src.resolve():
            print(f"[ERROR] {src}: output would overwrite the source; choose another --out-dir")
            failures += 1
            continue
        if out.exists() and not args.force:
            print(f"[SKIP] {out}: exists (use --force to overwrite)")
            continue

        try:
            data = src.read_bytes()
            if src.suffix.lower() in {".jpg", ".jpeg"}:
                payload, detail = compress_jpeg(src, data, max_bytes, args)
            else:
                payload, detail = compress_png(src, data, max_bytes, args)
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(payload)
        except Exception as exc:
            print(f"[FAIL] {src}: {exc}")
            failures += 1
            continue

        pct = (len(payload) / len(data) * 100.0 - 100.0) if data else 0.0
        status = "OK" if len(payload) <= max_bytes else "OVER"
        if status == "OVER":
            failures += 1
        print(
            f"[{status}] {src} -> {out} | {_fmt(len(data))} -> {_fmt(len(payload))} "
            f"({pct:+.1f}%) | {detail}"
        )
        if status == "OVER":
            print(f"       still over {args.max_mb:g} MB ({max_bytes} bytes); "
                  f"convert to JPG/JPEG or lower --min-psnr for PNG")

    print(f"\nDone: {len(jobs) - failures}/{len(jobs)} output(s) within {args.max_mb:g} MB.")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
