#!/usr/bin/env bash
# Step 6 — build dist/ against a real pack, then restore the synthetic demo pack.
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "$SCRIPT_DIR/lib/common.sh"

usage() {
  cat <<'EOF'
Usage: scripts/06-build-real.sh [pack_dir]

Builds dist/ with the given pack (default: public/real-unit-data) swapped into
public/unit-data for the duration of the build. The synthetic demo pack is
snapshotted first and restored by EXIT/INT/TERM traps, even on failure.
Requires: public/unit-data clean in git, a pack that passes 04-validate-pack.py.
EOF
}

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  usage
  exit 0
fi
if [[ $# -gt 1 ]]; then
  usage
  exit 2
fi

DEMO_DIR="$ROOT/public/unit-data"
PACK_DIR="$(abs_path "${1:-$ROOT/public/real-unit-data}")"

command -v git >/dev/null 2>&1 || die "git is required."
command -v npm >/dev/null 2>&1 || die "npm is required."
command -v python3 >/dev/null 2>&1 || die "python3 is required."
[[ -d "$PACK_DIR" ]] || die "Pack dir not found: $PACK_DIR"
[[ "$PACK_DIR" != "$DEMO_DIR" ]] || die "pack_dir must not be the synthetic demo pack."
[[ -d "$DEMO_DIR" ]] || die "Synthetic demo pack not found: $DEMO_DIR"

git -C "$ROOT" rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "Repo root is not a git work tree: $ROOT"
DIRTY="$(git -C "$ROOT" status --porcelain -- public/unit-data || true)"
if [[ -n "$DIRTY" ]]; then
  err "public/unit-data has uncommitted changes:"
  printf '%s\n' "$DIRTY" >&2
  die "Restore/commit the synthetic demo pack before building a real pack."
fi

info "Validating pack before build: $PACK_DIR"
if ! python3 "$SCRIPT_DIR/04-validate-pack.py" "$PACK_DIR" --repo "$ROOT"; then
  die "Pack validation failed — fix the errors above before building."
fi

BACKUP_DIR_TMP="$(mktemp -d "${TMPDIR:-/tmp}/ops-demo-pack.XXXXXX")"
cp -a -- "$DEMO_DIR/." "$BACKUP_DIR_TMP/"
if [[ ! -f "$BACKUP_DIR_TMP/manifest.json" ]]; then
  rm -rf -- "$BACKUP_DIR_TMP"
  die "Could not snapshot public/unit-data (manifest.json missing from the snapshot)."
fi
RESTORE_NEEDED=1

restore_demo() {
  if [[ "${RESTORE_NEEDED:-0}" == "1" ]]; then
    RESTORE_NEEDED=0
    if [[ -d "$DEMO_DIR" ]]; then rm -rf -- "$DEMO_DIR"; fi
    mkdir -p -- "$DEMO_DIR"
    cp -a -- "$BACKUP_DIR_TMP/." "$DEMO_DIR/"
    rm -rf -- "$BACKUP_DIR_TMP"
    info "Synthetic demo pack restored in public/unit-data."
  fi
}

cleanup() {
  local rc=$?
  trap - EXIT INT TERM
  restore_demo
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

info "Swapping pack into public/unit-data (demo pack snapshotted in $BACKUP_DIR_TMP) ..."
rm -rf -- "$DEMO_DIR"
mkdir -p -- "$DEMO_DIR/drawings"
for name in manifest.json tags.json interlocks.json legend.json; do
  cp -- "$PACK_DIR/$name" "$DEMO_DIR/$name"
done

# Copy ONLY the PNGs referenced by manifest.sheets (never unreferenced/stray files).
mapfile -d '' -t referenced_pngs < <(python3 - "$PACK_DIR/manifest.json" <<'PY'
import json
import sys

with open(sys.argv[1], encoding="utf-8") as fh:
    manifest = json.load(fh)
for sheet in manifest.get("sheets", []):
    rel = sheet.get("file") if isinstance(sheet, dict) else None
    if isinstance(rel, str):
        sys.stdout.write(rel + "\0")
PY
)
if (( ${#referenced_pngs[@]} == 0 )); then
  die "Pack manifest references no drawings/*.png — nothing to copy."
fi
for rel in "${referenced_pngs[@]}"; do
  if [[ ! -f "$PACK_DIR/$rel" ]]; then
    die "Manifest-referenced drawing is missing from the pack: $rel"
  fi
  mkdir -p -- "$(dirname -- "$DEMO_DIR/$rel")"
  cp -- "$PACK_DIR/$rel" "$DEMO_DIR/$rel"
done
pngs=("${referenced_pngs[@]}")

if [[ -d "$PACK_DIR/models" ]]; then
  shopt -s nullglob
  glbs=("$PACK_DIR/models/"*.glb)
  shopt -u nullglob
  if (( ${#glbs[@]} > 0 )); then
    mkdir -p -- "$DEMO_DIR/models"
    for glb in "${glbs[@]}"; do
      cp -- "$glb" "$DEMO_DIR/models/"
    done
    info "Copied ${#glbs[@]} models/*.glb (referenced by the precache glob in vite.config.ts)."
  fi
fi
info "Installed ${#pngs[@]} PNG(s) + 4 JSON files from the pack (stray files ignored)."
info "Running npm run build ..."
if ! ( cd -- "$ROOT" && npm run build ); then
  die "npm run build failed — the synthetic demo pack will be restored by the EXIT trap."
fi

info "Auditing dist/sw.js (precache + runtime cache)..."
if ! python3 - "$ROOT/dist/sw.js" "$PACK_DIR/manifest.json" <<'PY'
import json
import re
import sys

sw_path, manifest_path = sys.argv[1], sys.argv[2]
try:
    with open(sw_path, encoding="utf-8") as fh:
        text = fh.read()
except OSError as exc:
    print(f"cannot read {sw_path}: {exc}", file=sys.stderr)
    raise SystemExit(1)

try:
    with open(manifest_path, encoding="utf-8") as fh:
        manifest = json.load(fh)
    sheet_count = len(manifest.get("sheets", []))
except (OSError, ValueError, AttributeError) as exc:
    print(f"cannot read manifest: {exc}", file=sys.stderr)
    raise SystemExit(1)

block_match = re.search(r"precacheAndRoute\(\s*(\[.*?\])", text, re.S)
precache_block = block_match.group(1) if block_match else text
urls = re.findall(r'url\s*:\s*"([^"]+)"', precache_block)
errors = []

drawing_entries = [url for url in urls if "unit-data/drawings/" in url]
if drawing_entries:
    errors.append(f"{len(drawing_entries)} drawing PNG(s) are precached (expected 0)")

seen = set()
dups = set()
for url in urls:
    if url in seen:
        dups.add(url)
    seen.add(url)
if dups:
    errors.append(f"{len(dups)} duplicate precache URL(s)")

anchor = re.search(r"drawings-v1", text)
max_entries = None
if not anchor:
    errors.append("drawings-v1 runtime cache not found in dist/sw.js")
else:
    # The generated call is: new CacheFirst({cacheName:"drawings-v1",plugins:[...]})
    around = text[max(0, anchor.start() - 200) : anchor.start() + 400]
    after = text[anchor.start() : anchor.start() + 400]
    match = re.search(r"maxEntries\s*:\s*(\d+)", after)
    if match:
        max_entries = int(match.group(1))
    if not re.search(r"CacheFirst", around):
        errors.append("drawings-v1 route is not CacheFirst")
    if max_entries is None:
        errors.append("drawings-v1 maxEntries not found in dist/sw.js")
    elif max_entries < sheet_count:
        errors.append(f"drawings-v1 maxEntries ({max_entries}) < sheet count ({sheet_count})")

print(
    f"precache entries: {len(urls)} | drawings precached: {len(drawing_entries)} | "
    f"sheet count: {sheet_count} | drawings-v1 maxEntries: {max_entries}"
)
for message in errors:
    print(f"AUDIT ERROR: {message}", file=sys.stderr)
raise SystemExit(1 if errors else 0)
PY
then
  die "dist/sw.js audit failed — the synthetic demo pack will be restored by the EXIT trap."
fi
ok "dist/sw.js audit passed."

restore_demo

FINAL_STATUS="$(git -C "$ROOT" status --porcelain -- public/unit-data || true)"
if [[ -n "$FINAL_STATUS" ]]; then
  warn "public/unit-data shows changes after restore:"
  printf '%s\n' "$FINAL_STATUS"
else
  ok "public/unit-data is byte-identical to the tracked synthetic demo pack (git status clean)."
fi

cat <<'EOF'

Real build is ready in dist/ (contains the real pack; dist/ is git- and cline-ignored).

Next steps:
  1. Keep Cline closed while dist/ holds real plant data.
  2. Deploy to the phone: scripts/07-deploy-phone.sh
  3. BEFORE reopening Cline: scripts/07-deploy-phone.sh --clean-dist --rebuild-demo
EOF