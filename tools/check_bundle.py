#!/usr/bin/env python3
"""Check a TangibleQR Generator 2.0 meeting bundle before sending it to the machine.

Usage:
    python3 check_bundle.py path/to/meeting_YYYYMMDD_HHMM.zip
    python3 check_bundle.py path/to/meeting_YYYYMMDD_HHMM      (unzipped folder)

The bundle holds meeting.json plus, for each seat, card_seatN_regR.png and
card_seatN_regR.holes.json. A .zip is unzipped next to itself first.

For every card it checks that the PNG size matches the hole list (width in
printer dots, length in mm), that every hole lies on the card, and the
smallest paper bridge between holes. It writes card_..._check.svg next to each
card: the printer image at true size (mm) with the holes drawn as red rings,
so you can see that Python reads the same coordinates the generator drew.

Standard library only; no Pillow needed. Exit code 1 if any check fails.
"""
import base64
import json
import math
import struct
import sys
import zipfile
from pathlib import Path


def resolve_bundle(path):
    """Return the folder that holds meeting.json: unzips a .zip next to itself, and
    steps into a single sub-folder (the generator's zip wraps files in one)."""
    path = Path(path)
    if path.suffix.lower() == ".zip":
        out = path.with_suffix("")
        with zipfile.ZipFile(path) as z:
            for name in z.namelist():
                parts = Path(name).parts
                if Path(name).is_absolute() or ".." in parts:
                    raise SystemExit(f"Refusing unsafe path in zip: {name}")
            z.extractall(out)
        path = out
    if not (path / "meeting.json").exists():
        subs = [d for d in path.iterdir() if d.is_dir() and (d / "meeting.json").exists()]
        if len(subs) == 1:
            path = subs[0]
    if not (path / "meeting.json").exists():
        raise SystemExit(f"No meeting.json found in {path}")
    return path


def png_size(path):
    """Width and height in pixels, read from the PNG header."""
    with open(path, "rb") as f:
        head = f.read(24)
    if head[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"{path.name} is not a PNG")
    return struct.unpack(">II", head[16:24])


def min_bridge(holes, sizes):
    """Smallest paper left between any two holes, in mm."""
    best = math.inf
    for i in range(len(holes)):
        for j in range(i + 1, len(holes)):
            a, b = holes[i], holes[j]
            gap = math.hypot(a["x"] - b["x"], a["y"] - b["y"]) - (sizes[a["head"]] + sizes[b["head"]]) / 2
            best = min(best, gap)
    return best


def overlay_svg(card, png_path, sizes, out_path):
    w_mm = card["width_px"] / card["dots_per_mm"]
    h_mm = card["length_mm"]
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w_mm}mm" height="{h_mm}mm" '
        f'viewBox="0 0 {w_mm} {h_mm}">',
        f'<rect width="{w_mm}" height="{h_mm}" fill="#fff"/>',
    ]
    if png_path.exists():
        data = base64.b64encode(png_path.read_bytes()).decode()
        parts.append(
            f'<image href="data:image/png;base64,{data}" x="0" y="0" width="{w_mm}" height="{h_mm}" '
            'style="image-rendering:pixelated"/>'
        )
    for h in card["holes"] + card.get("align", []):
        r = sizes[h.get("head", 1)] / 2
        parts.append(f'<circle cx="{h["x"]}" cy="{h["y"]}" r="{r}" fill="none" stroke="#E0412C" stroke-width="0.12"/>')
    for h in card.get("reserved_centre_holes", []):
        r = sizes[2] / 2
        parts.append(
            f'<circle cx="{h["x"]}" cy="{h["y"]}" r="{r}" fill="none" stroke="#E0412C" '
            'stroke-width="0.12" stroke-dasharray="0.3 0.25"/>'
        )
    parts.append("</svg>")
    out_path.write_text("\n".join(parts))


def main(folder):
    folder = resolve_bundle(folder)
    meeting = json.loads((folder / "meeting.json").read_text())
    machine = meeting["machine"]
    sizes = {1: machine["hole1"], 2: machine["holeCenter"]}
    min_ok = machine["minBridge"]
    dpm = meeting["printer"]["dots_per_mm"]
    failed = False

    print(f"{meeting['meeting']} · {len(meeting['seats'])} seats · machine profile {machine['version']}")
    print(f"{'seat':>4} {'reg':>4} {'holes':>5} {'png':>11} {'length':>8} {'min bridge':>10}  result")
    for seat in meeting["seats"]:
        card = json.loads((folder / seat["holes"]).read_text())
        png = folder / seat["png"]
        problems = []

        if png.exists():
            w, h = png_size(png)
            if w != card["width_px"]:
                problems.append(f"PNG is {w} dots wide, hole list says {card['width_px']}")
            if abs(h / dpm - card["length_mm"]) > 0.2:
                problems.append(f"PNG is {h / dpm:.2f} mm long, hole list says {card['length_mm']}")
            png_txt = f"{w}x{h}"
        else:
            png_txt = "missing"
            problems.append("PNG missing")

        w_mm = card["width_px"] / card["dots_per_mm"]
        all_holes = card["holes"] + card.get("align", [])
        for hole in all_holes:
            r = sizes[hole.get("head", 1)] / 2
            if not (r <= hole["x"] <= w_mm - r and r <= hole["y"] <= card["length_mm"] - r):
                problems.append(f"hole at ({hole['x']}, {hole['y']}) is off the card")
        bridge = min_bridge([dict(hh, head=hh.get("head", 1)) for hh in all_holes], sizes)
        if bridge < min_ok - 1e-6:
            problems.append(f"bridge {bridge:.2f} mm < {min_ok} mm")

        overlay_svg(card, png, sizes, folder / (Path(seat["png"]).stem + "_check.svg"))
        result = "ok" if not problems else "; ".join(problems)
        failed |= bool(problems)
        print(f"{seat['seat']:>4} {seat['reg']:>4} {len(card['holes']):>5} {png_txt:>11} "
              f"{card['length_mm']:>6.1f}mm {bridge:>8.2f}mm  {result}")

    print("Overlays written as *_check.svg. Open one in a browser to see holes on the printed card.")
    return 1 if failed else 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(2)
    sys.exit(main(sys.argv[1]))
