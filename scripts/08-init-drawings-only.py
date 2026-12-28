#!/usr/bin/env python3
"""Step 8 — build a drawings-only unit-data pack (scanned PDFs, no spreadsheet).

Pure Python stdlib (zero pip installs). Scans <pack>/drawings/*.png, reads each
sheet's pixel size from the PNG IHDR chunk, and writes the 4 JSON files matching
the exact src/types/unitData.ts contract:

  manifest.json   unitName, unitCode, sourceRev, updatedAt, coordinateSystem,
                  units, sheets[] (id,title,type,file,width,height,section),
                  model3d
  tags.json       [] (no tag register yet — add pins in the app and merge back)
  interlocks.json []
  legend.json     { fluids: {}, insulation: {}, isaPrefixes: {} } (cleared so
                  synthetic demo codes never falsely decode real lines)

Every sheet gets type="pid". The optional v2 `section` group is derived from a
trailing page number in the filename stem:
  46-54   -> "Legends & Notes"
  55-88   -> "Process P&IDs"
  89-104  -> "Utilities & Drains"
  otherwise -> "Drawings"

Existing JSON files in the pack are never overwritten unless --force is given.
At the end scripts/04-validate-pack.py is run automatically on the pack.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import struct
import subprocess
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(SCRIPT_DIR)
VALIDATOR = os.path.join(SCRIPT_DIR, "04-validate-pack.py")
DEFAULT_PACK = os.path.join(REPO_ROOT, "public", "real-unit-data")

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
JSON_FILES = ("manifest.json", "tags.json", "interlocks.json", "legend.json")

DEFAULT_COORDINATE_SYSTEM = {
    "pid2d": "normalized-0-to-1-top-left-origin",
    "model3d": "threejs-y-up-1-unit-eq-1-meter",
}

# Kept empty on purpose: demo codes must never decode real plant line numbers.
CLEARED_LEGEND = {
    "fluids": {},
    "insulation": {},
    "isaPrefixes": {},
}

PAGE_SUFFIX_RE = re.compile(r"(\d+)$")


def fail(message):
    print(f"error: {message}", file=sys.stderr)
    raise SystemExit(1)


def clean_path_arg(value):
    """Sanitize pasted/quoted/drag-dropped paths (quotes, spaces, ~)."""
    text = (value or "").strip()
    while len(text) >= 2 and text[0] == text[-1] and text[0] in "\"'":
        text = text[1:-1].strip()
    text = text.replace("\\ ", " ").replace("\\&", "&")
    if text == "~":
        text = os.path.expanduser("~")
    elif text.startswith("~/"):
        text = os.path.expanduser("~") + text[1:]
    return text


def write_json(path, payload):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, indent=2, ensure_ascii=False, allow_nan=False)
        fh.write("\n")


def png_dimensions(path):
    try:
        with open(path, "rb") as fh:
            head = fh.read(24)
    except OSError as exc:
        fail(f"cannot read PNG ({exc.strerror or exc}): {path}")
    if len(head) < 8 or head[:8] != PNG_SIGNATURE:
        fail(f"not a valid PNG (bad signature): {path}")
    if len(head) < 24 or head[12:16] != b"IHDR":
        fail(f"not a valid PNG (no IHDR chunk): {path}")
    width, height = struct.unpack(">II", head[16:24])
    if width <= 0 or height <= 0:
        fail(f"PNG has invalid dimensions {width}x{height}: {path}")
    return width, height


def section_for(stem):
    """Map a trailing page number to the Sheet Picker section group."""
    match = PAGE_SUFFIX_RE.search(stem)
    if match:
        page = int(match.group(1))
        if 46 <= page <= 54:
            return "Legends & Notes"
        if 55 <= page <= 88:
            return "Process P&IDs"
        if 89 <= page <= 104:
            return "Utilities & Drains"
    return "Drawings"


def discover_drawings(drawings_dir):
    if not os.path.isdir(drawings_dir):
        fail(f"drawings dir not found: {drawings_dir}")
    entries = []
    for name in sorted(os.listdir(drawings_dir)):
        path = os.path.join(drawings_dir, name)
        if not os.path.isfile(path) or not name.lower().endswith(".png"):
            continue
        width, height = png_dimensions(path)
        stem = os.path.splitext(name)[0]
        entries.append((name, stem, width, height))
    if not entries:
        fail(f"no *.png drawings found in: {drawings_dir}")
    return entries

def build_manifest(entries, unit_name, unit_code, source_rev):
    sheets = []
    for name, stem, width, height in entries:
        sheets.append(
            {
                "id": stem,
                "title": stem,
                "type": "pid",
                "file": "drawings/" + name,
                "width": width,
                "height": height,
                "section": section_for(stem),
            }
        )
    sheets.sort(key=lambda entry: entry["id"])
    return {
        "unitName": unit_name,
        "unitCode": unit_code,
        "sourceRev": source_rev,
        "updatedAt": dt.date.today().isoformat(),
        "coordinateSystem": dict(DEFAULT_COORDINATE_SYSTEM),
        "units": {},
        "sheets": sheets,
        "model3d": None,
    }


def run_validator(pack_dir):
    if not os.path.isfile(VALIDATOR):
        print("warning: 04-validate-pack.py not found — skipping validation", file=sys.stderr)
        return 0
    result = subprocess.run(
        [sys.executable, VALIDATOR, pack_dir, "--repo", REPO_ROOT],
        check=False,
    )
    return result.returncode


def main():
    parser = argparse.ArgumentParser(
        description=(
            "Build a drawings-only unit-data pack (manifest/tags/interlocks/legend JSON) "
            "from <pack>/drawings/*.png — pure Python stdlib."
        ),
    )
    parser.add_argument(
        "--pack",
        default=DEFAULT_PACK,
        help="pack directory (default: public/real-unit-data)",
    )
    parser.add_argument("--unit-code", default="UNIT-10", help='manifest unitCode (default: "UNIT-10")')
    parser.add_argument("--unit-name", default="Unit 10 CDU", help='manifest unitName (default: "Unit 10 CDU")')
    parser.add_argument("--rev", default="Rev F", help='manifest sourceRev (default: "Rev F")')
    parser.add_argument(
        "--force",
        action="store_true",
        help="overwrite existing JSON files in the pack",
    )
    args = parser.parse_args()

    pack_dir = os.path.abspath(os.path.expanduser(clean_path_arg(args.pack)))
    unit_code = (args.unit_code or "").strip()
    unit_name = (args.unit_name or "").strip()
    source_rev = (args.rev or "").strip()
    if not unit_code:
        fail("--unit-code must not be empty")
    if not unit_name:
        fail("--unit-name must not be empty")
    if not source_rev:
        fail("--rev must not be empty")

    if not os.path.isdir(pack_dir):
        fail(f"pack dir not found: {pack_dir}")

    existing = [name for name in JSON_FILES if os.path.isfile(os.path.join(pack_dir, name))]
    if existing and not args.force:
        fail(
            "existing JSON file(s) would be overwritten: "
            + ", ".join(existing)
            + " — re-run with --force to overwrite"
        )

    entries = discover_drawings(os.path.join(pack_dir, "drawings"))
    manifest = build_manifest(entries, unit_name, unit_code, source_rev)

    write_json(os.path.join(pack_dir, "manifest.json"), manifest)
    write_json(os.path.join(pack_dir, "tags.json"), [])
    write_json(os.path.join(pack_dir, "interlocks.json"), [])
    write_json(os.path.join(pack_dir, "legend.json"), CLEARED_LEGEND)

    sections = {}
    for sheet in manifest["sheets"]:
        key = sheet["section"]
        sections[key] = sections.get(key, 0) + 1
    section_text = ", ".join(f"{key}: {value}" for key, value in sorted(sections.items()))
    print(f"Wrote manifest.json, tags.json, interlocks.json, legend.json → {pack_dir}")
    print(
        f"Sheets: {len(manifest['sheets'])} (type pid; {section_text}) | "
        f"tags: 0 | interlocks: 0 | legend entries: 0"
    )

    return run_validator(pack_dir)


if __name__ == "__main__":
    sys.exit(main())
