#!/usr/bin/env bash
# Step 2 — rasterize PDF pages to PNG drawings (+ optional starter manifest).
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "$SCRIPT_DIR/lib/common.sh"

PDF=""
OUT_DIR="$ROOT/public/real-unit-data/drawings"
PREFIX="PID-10"
FROM=""
TO=""
SCALE=3500
SHEET_TYPE="pid"
MANIFEST=""
DRY_RUN=0
CLEAN_PREFIX=0
SINGLEFILE=0

usage() {
  cat <<'EOF'
Usage: scripts/02-rasterize-pdf.sh --pdf PATH [options]

Options:
  --pdf PATH          Source PDF (required)
  --out DIR           PNG output dir (default: public/real-unit-data/drawings)
  --prefix STR        Filename prefix, URL-safe (default: PID-10)
  --from N            First page, 1-based (default: 1)
  --to N              Last page, inclusive (default: last page)
  --scale PX          Long-edge pixels for pdftoppm -scale-to (default: 3500)
  --sheet-type STR    "pid" or "plot" for new manifest entries (default: pid)
  --manifest PATH     Optional manifest.json to create/update
  --clean-prefix      Remove prior <prefix>-*.png / <prefix>.png before export
  --singlefile        With a single-page range, write <prefix>.png
  --dry-run           Print what would be done; write nothing
  -h, --help          Show this help
EOF
}

need_value() {
  [[ $# -ge 2 && -n "$2" ]] || die "Option $1 needs a value"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --pdf) need_value "$@"; PDF="$(sanitize_path "$2")"; shift 2 ;;
    --out) need_value "$@"; OUT_DIR="$(sanitize_path "$2")"; shift 2 ;;
    --prefix) need_value "$@"; PREFIX="$(trim_ws "$2")"; shift 2 ;;
    --from) need_value "$@"; FROM="$(trim_ws "$2")"; shift 2 ;;
    --to) need_value "$@"; TO="$(trim_ws "$2")"; shift 2 ;;
    --scale) need_value "$@"; SCALE="$(trim_ws "$2")"; shift 2 ;;
    --sheet-type) need_value "$@"; SHEET_TYPE="$(trim_ws "$2")"; shift 2 ;;
    --manifest) need_value "$@"; MANIFEST="$(sanitize_path "$2")"; shift 2 ;;
    --clean-prefix) CLEAN_PREFIX=1; shift ;;
    --singlefile) SINGLEFILE=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h | --help) usage; exit 0 ;;
    *) err "Unknown option: $1"; usage; exit 2 ;;
  esac
done

[[ -n "$PDF" ]] || { usage; die "--pdf is required"; }
command -v pdfinfo >/dev/null 2>&1 || die "Missing pdfinfo — install: sudo apt-get install -y poppler-utils"
command -v pdftoppm >/dev/null 2>&1 || die "Missing pdftoppm — install: sudo apt-get install -y poppler-utils"
command -v python3 >/dev/null 2>&1 || die "Missing python3 — install: sudo apt-get install -y python3"
[[ -f "$PDF" ]] || die "PDF not found: $PDF"
[[ "$PREFIX" =~ ^[A-Za-z0-9._-]+$ ]] ||
  die "--prefix must contain only letters, digits, dot, underscore or dash (URL-safe filenames): $PREFIX"
[[ "$SHEET_TYPE" == "pid" || "$SHEET_TYPE" == "plot" ]] ||
  die "--sheet-type must be pid or plot (the app's SheetType only supports those two)"
[[ "$SCALE" =~ ^[0-9]+$ ]] && (( SCALE > 0 )) || die "--scale must be a positive integer (got: $SCALE)"

OUT_DIR="$(abs_path "$OUT_DIR")"
if [[ -n "$MANIFEST" ]]; then
  MANIFEST="$(abs_path "$MANIFEST")"
fi

info "Reading PDF info..."
PDFINFO_OUT="$(pdfinfo -- "$PDF" 2>&1)" || die "pdfinfo failed for: $PDF"
PAGES="$(printf '%s\n' "$PDFINFO_OUT" | awk -F: '/^Pages:/{gsub(/[ \t]/,"",$2); print $2; exit}')"
PAGE_SIZE="$(printf '%s\n' "$PDFINFO_OUT" | awk -F: '/^Page size:/{sub(/^[ \t]+/,"",$2); print $2; exit}')"
[[ "$PAGES" =~ ^[0-9]+$ ]] && (( PAGES > 0 )) || die "Could not read the page count from pdfinfo."

[[ -n "$FROM" ]] || FROM=1
[[ -n "$TO" ]] || TO="$PAGES"
[[ "$FROM" =~ ^[0-9]+$ ]] || die "--from must be an integer (got: $FROM)"
[[ "$TO" =~ ^[0-9]+$ ]] || die "--to must be an integer (got: $TO)"
if (( FROM < 1 || TO > PAGES || FROM > TO )); then
  die "Invalid page range ${FROM}-${TO} — PDF has ${PAGES} page(s). Aborting cleanly."
fi

EXPECTED=$((TO - FROM + 1))
if (( SINGLEFILE == 1 && EXPECTED != 1 )); then
  die "--singlefile only works with a single-page range (got ${EXPECTED} pages)."
fi

info "PDF pages: $PAGES | page size: ${PAGE_SIZE:-unknown}"
info "Rasterizing page(s) ${FROM}-${TO} (${EXPECTED} sheet(s)) at -scale-to $SCALE px → $OUT_DIR"
info "Prefix: $PREFIX | sheet type for new manifest entries: $SHEET_TYPE"

cmd=(pdftoppm -png -scale-to "$SCALE")
if (( SINGLEFILE == 1 )); then
  cmd+=(-singlefile -f "$FROM" -l "$TO")
else
  cmd+=(-f "$FROM" -l "$TO")
fi
cmd+=("$PDF" "$OUT_DIR/$PREFIX")

if (( DRY_RUN == 1 )); then
  info "[dry-run] Would run: $(printf '%q ' "${cmd[@]}")"
  if (( CLEAN_PREFIX == 1 )); then
    stale=()
    if [[ -f "$OUT_DIR/$PREFIX.png" ]]; then stale+=("$OUT_DIR/$PREFIX.png"); fi
    shopt -s nullglob
    stale+=("$OUT_DIR/$PREFIX"-*.png)
    shopt -u nullglob
    info "[dry-run] Would remove ${#stale[@]} prior file(s) matching ${PREFIX}.png / ${PREFIX}-*.png"
  fi
  if [[ -n "$MANIFEST" ]]; then
    info "[dry-run] Would create/update manifest: $MANIFEST (${EXPECTED} sheet entr$([[ $EXPECTED -eq 1 ]] && echo y || echo ies))"
  fi
  info "[dry-run] Nothing written."
  exit 0
fi
mkdir -p -- "$OUT_DIR"

if (( CLEAN_PREFIX == 1 )); then
  stale=()
  if [[ -f "$OUT_DIR/$PREFIX.png" ]]; then stale+=("$OUT_DIR/$PREFIX.png"); fi
  shopt -s nullglob
  stale+=("$OUT_DIR/$PREFIX"-*.png)
  shopt -u nullglob
  if (( ${#stale[@]} > 0 )); then
    for old in "${stale[@]}"; do rm -f -- "$old"; done
    info "Removed ${#stale[@]} prior ${PREFIX} PNG(s)."
  fi
fi

if ! "${cmd[@]}"; then
  die "pdftoppm failed."
fi

exported=()
if [[ -f "$OUT_DIR/$PREFIX.png" ]]; then exported+=("$OUT_DIR/$PREFIX.png"); fi
shopt -s nullglob
exported+=("$OUT_DIR/$PREFIX"-*.png)
shopt -u nullglob
if (( ${#exported[@]} != EXPECTED )); then
  die "Expected ${EXPECTED} exported PNG(s) but found ${#exported[@]} matching ${PREFIX}*.png in $OUT_DIR (use --clean-prefix if older pages with this prefix exist)."
fi

# ---- dimensions, sizes, large-file flags (pure stdlib IHDR read) ----
dims_tsv="$(python3 - "$OUT_DIR" "$PREFIX" <<'PY'
import os
import struct
import sys

out_dir, prefix = sys.argv[1], sys.argv[2]
names = []
single = prefix + ".png"
if os.path.isfile(os.path.join(out_dir, single)):
    names.append(single)
for name in sorted(os.listdir(out_dir)):
    if name.startswith(prefix + "-") and name.lower().endswith(".png") and name not in names:
        names.append(name)

for name in names:
    path = os.path.join(out_dir, name)
    size = os.path.getsize(path)
    with open(path, "rb") as fh:
        head = fh.read(24)
    if len(head) < 24 or head[:8] != b"\x89PNG\r\n\x1a\n" or head[12:16] != b"IHDR":
        print(f"BAD\t0\t0\t{size}\t{name}")
        continue
    width, height = struct.unpack(">II", head[16:24])
    print(f"OK\t{width}\t{height}\t{size}\t{name}")
PY
)"

TOTAL_BYTES=0
BIG_FILES=()
while IFS=$'\t' read -r dim_status width height bytes name; do
  [[ -n "${name:-}" ]] || continue
  if [[ "$dim_status" != "OK" ]]; then
    die "Exported file is not a valid PNG (bad signature/IHDR): $OUT_DIR/$name"
  fi
  TOTAL_BYTES=$((TOTAL_BYTES + bytes))
  printf '  %-24s %5s x %-5s  %s MB\n' "$name" "$width" "$height" \
    "$(awk -v b="$bytes" 'BEGIN{printf "%.2f", b/1048576}')"
  if (( bytes > 5 * 1024 * 1024 )); then
    BIG_FILES+=("$OUT_DIR/$name")
  fi
done <<<"$dims_tsv"

TOTAL_MB="$(awk -v b="$TOTAL_BYTES" 'BEGIN{printf "%.2f", b/1048576}')"
info "Exported ${#exported[@]} PNG(s), total ${TOTAL_MB} MB."

if (( ${#BIG_FILES[@]} > 0 )); then
  warn "${#BIG_FILES[@]} PNG(s) exceed 5 MB — consider shrinking them (optional, keeps the phone cache small):"
  for big in "${BIG_FILES[@]}"; do
    printf '  pngquant --quality=65-90 --skip-if-larger --ext .png --force -- %q\n' "$big"
  done
fi
# ---- optional starter manifest.json (pure Python IHDR dims) ----
if [[ -n "$MANIFEST" ]]; then
  manifest_tsv="$(python3 - "$MANIFEST" "$SHEET_TYPE" "$OUT_DIR" "$PREFIX" <<'PY'
import datetime
import json
import os
import struct
import sys

manifest_path, sheet_type, out_dir, prefix = sys.argv[1:5]

names = []
single = prefix + ".png"
if os.path.isfile(os.path.join(out_dir, single)):
    names.append(single)
for name in sorted(os.listdir(out_dir)):
    if name.startswith(prefix + "-") and name.lower().endswith(".png") and name not in names:
        names.append(name)


def png_dimensions(path):
    with open(path, "rb") as fh:
        head = fh.read(24)
    if len(head) < 24 or head[:8] != b"\x89PNG\r\n\x1a\n" or head[12:16] != b"IHDR":
        raise ValueError(f"not a PNG with IHDR: {path}")
    return struct.unpack(">II", head[16:24])


today = datetime.date.today().isoformat()
if os.path.isfile(manifest_path):
    with open(manifest_path, encoding="utf-8") as fh:
        manifest = json.load(fh)
    if not isinstance(manifest, dict):
        raise SystemExit("existing manifest.json is not a JSON object")
else:
    manifest = {
        "unitName": "Unit (edit unitName)",
        "unitCode": "UNIT-CODE",
        "sourceRev": "Rev0",
        "updatedAt": today,
        "coordinateSystem": {
            "pid2d": "normalized-0-to-1-top-left-origin",
            "model3d": "threejs-y-up-1-unit-eq-1-meter",
        },
        "units": {},
        "sheets": [],
        "model3d": None,
    }

sheets = manifest.get("sheets")
if not isinstance(sheets, list):
    sheets = []
    manifest["sheets"] = sheets
by_id = {entry.get("id"): entry for entry in sheets if isinstance(entry, dict)}

for name in names:
    stem = os.path.splitext(name)[0]
    width, height = png_dimensions(os.path.join(out_dir, name))
    rel = "drawings/" + name
    entry = by_id.get(stem)
    if entry is None:
        entry = {
            "id": stem,
            "title": stem,
            "type": sheet_type,
            "file": rel,
            "width": width,
            "height": height,
        }
        sheets.append(entry)
        by_id[stem] = entry
    else:
        entry["file"] = rel
        entry["width"] = width
        entry["height"] = height
        entry.setdefault("title", stem)
        entry.setdefault("type", sheet_type)
    print(f"ENTRY\t{stem}\t{width}\t{height}")

manifest["updatedAt"] = today
os.makedirs(os.path.dirname(manifest_path) or ".", exist_ok=True)
with open(manifest_path, "w", encoding="utf-8") as fh:
    json.dump(manifest, fh, indent=2, ensure_ascii=False, allow_nan=False)
    fh.write("\n")
print(f"TOTAL\t{len(sheets)}")
PY
)" || die "Failed to update manifest: $MANIFEST"

  total_sheets="$(printf '%s\n' "$manifest_tsv" | awk -F'\t' '$1=="TOTAL"{print $2; exit}')"
  ok "Manifest updated: $MANIFEST (${total_sheets:-?} sheet entries)"
  printf '%s\n' "$manifest_tsv" | awk -F'\t' '$1=="ENTRY"{printf "  %-24s %s x %s\n", $2, $3, $4}'
fi

# ---- cache-cap warning (drawings-v1 maxEntries from vite.config.ts) ----
MAX_ENTRIES="$(vite_max_entries 2>/dev/null || true)"
if [[ -n "$MAX_ENTRIES" ]]; then
  shopt -s nullglob
  all_pngs=("$OUT_DIR"/*.png)
  shopt -u nullglob
  if (( ${#all_pngs[@]} > MAX_ENTRIES )); then
    warn "${#all_pngs[@]} PNG(s) in $OUT_DIR exceed drawings-v1 maxEntries (${MAX_ENTRIES}) from vite.config.ts — older sheets would be evicted from the offline cache."
  else
    info "${#all_pngs[@]} PNG(s) in $OUT_DIR; drawings-v1 maxEntries = ${MAX_ENTRIES} (OK)."
  fi
else
  warn "Could not parse drawings-v1 maxEntries from vite.config.ts — cache-cap check skipped."
fi

ok "Rasterize complete."
