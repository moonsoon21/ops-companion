#!/usr/bin/env bash
# Step 7 — serve dist/ to a USB phone (adb reverse + vite preview) or clean dist/.
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "$SCRIPT_DIR/lib/common.sh"

PORT=4173
CLEAN=0
REBUILD=0

usage() {
  cat <<'EOF'
Usage: scripts/07-deploy-phone.sh [options]

Default: checks adb devices, runs `adb reverse tcp:4173 tcp:4173`, then serves
dist/ with `npm run preview -- --port 4173 --strictPort`. On the phone, open
Chrome and browse to localhost:4173.

Options:
  --clean-dist            Remove dist/ (clears real plant data from the build folder)
  --rebuild-demo          With --clean-dist: rebuild dist/ from the synthetic demo pack
  -h, --help              Show this help
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --clean-dist) CLEAN=1; shift ;;
    --rebuild-demo) REBUILD=1; shift ;;
    -h | --help) usage; exit 0 ;;
    *) err "Unknown option: $1"; usage; exit 2 ;;
  esac
done

if (( REBUILD == 1 && CLEAN == 0 )); then
  die "--rebuild-demo must be combined with --clean-dist"
fi

if (( CLEAN == 1 )); then
  if (( REBUILD == 0 )); then
    if [[ -d "$ROOT/dist" ]]; then
      rm -rf -- "$ROOT/dist"
      ok "dist/ removed — real plant data cleared from the build output."
    else
      info "dist/ is already absent — nothing to clean."
    fi
    exit 0
  fi

  command -v git >/dev/null 2>&1 || die "git is required to verify the demo pack is restored."
  DIRTY="$(git -C "$ROOT" status --porcelain -- public/unit-data || true)"
  if [[ -n "$DIRTY" ]]; then
    err "public/unit-data has uncommitted changes — the synthetic demo pack is not restored:"
    printf '%s\n' "$DIRTY" >&2
    die "Restore it first (or let scripts/06-build-real.sh finish), then re-run --clean-dist --rebuild-demo."
  fi
  info "Removing dist/ ..."
  rm -rf -- "$ROOT/dist"
  info "Rebuilding dist/ from the restored synthetic demo pack ..."
  if ! ( cd -- "$ROOT" && npm run build ); then
    die "npm run build failed (demo pack) — dist/ is missing; re-run npm run build once the error is fixed."
  fi
  ok "dist/ rebuilt from the synthetic demo pack — real data cleared."
  exit 0
fi
# ---- deploy mode ----
[[ -f "$ROOT/dist/sw.js" ]] || die "dist/ not found — build first (menu 6 for the real pack, or npm run build for the demo)."

info "dist/ pack summary (manifest only, no tag data):"
python3 - "$ROOT/dist/unit-data/manifest.json" <<'PY'
import json
import os
import sys

path = sys.argv[1]
if not os.path.isfile(path):
    print("  manifest.json not found in dist/unit-data (was the build run?)")
    raise SystemExit(0)
try:
    with open(path, encoding="utf-8") as fh:
        manifest = json.load(fh)
    sheets = manifest.get("sheets") if isinstance(manifest.get("sheets"), list) else []
    print(f"  unitCode: {manifest.get('unitCode')} | sheets: {len(sheets)}")
except (OSError, ValueError) as exc:
    print(f"  manifest unreadable: {exc}")
PY

command -v adb >/dev/null 2>&1 || die "adb not found — install: sudo apt-get install -y adb"
command -v npm >/dev/null 2>&1 || die "npm not found."

info "Checking USB devices (adb devices)..."
ADB_OUT="$(adb devices 2>&1 || true)"
DEVICES=()
while IFS= read -r line; do
  [[ -z "$line" ]] && continue
  [[ "$line" == "List of devices attached"* ]] && continue
  [[ "$line" == *$'\t'* ]] || continue
  serial="${line%%[[:space:]]*}"
  state="$(trim_ws "${line#"$serial"}")"
  [[ -n "$serial" && -n "$state" ]] || continue
  DEVICES+=("$serial"$'\t'"$state")
done <<<"$ADB_OUT"

SELECTED=""
if [[ -n "${ANDROID_SERIAL:-}" ]]; then
  for entry in "${DEVICES[@]:-}"; do
    [[ -z "$entry" ]] && continue
    if [[ "${entry%%$'\t'*}" == "$ANDROID_SERIAL" ]]; then
      SELECTED="$entry"
    fi
  done
  [[ -n "$SELECTED" ]] || die "ANDROID_SERIAL=$ANDROID_SERIAL not found in adb devices."
elif (( ${#DEVICES[@]} == 0 )); then
  cat >&2 <<'EOF'
[error] No Android device detected by adb.
  - Plug the phone in with a data-capable USB cable.
  - Enable Developer options → USB debugging.
  - Unlock the phone and tap "Allow" on the USB debugging prompt.
  - Run `adb devices` again; it should list "<serial>  device".
EOF
  exit 1
elif (( ${#DEVICES[@]} > 1 )); then
  err "More than one device/emulator detected:"
  for entry in "${DEVICES[@]}"; do
    printf '  - %s (%s)\n' "${entry%%$'\t'*}" "$(trim_ws "${entry#*$'\t'}" | cut -d' ' -f1)" >&2
  done
  die "Unplug the others or set ANDROID_SERIAL=<serial> and re-run."
else
  SELECTED="${DEVICES[0]}"
fi

SERIAL="${SELECTED%%$'\t'*}"
STATE="$(trim_ws "${SELECTED#*$'\t'}")"
case "$STATE" in
  device*) ok "Device ready: $SERIAL" ;;
  unauthorized*)
    cat >&2 <<'EOF'
[error] Device is unauthorized.
  - Unlock the phone and accept the "Allow USB debugging?" prompt.
  - If no prompt appears: unplug/replug, or run `adb kill-server && adb devices`.
EOF
    exit 1
    ;;
  "no permissions"*)
    cat >&2 <<'EOF'
[error] adb has no permission to talk to the device.
  - Reconnect the cable, check `lsusb` and add a udev rule for the vendor id.
  - Make sure your user is in the plugdev group (log out/in after adding), or
    keep the adb server running as your own user (not root).
EOF
    exit 1
    ;;
  offline*)
    cat >&2 <<'EOF'
[error] Device is offline.
  - Reconnect the USB cable, unlock the phone, then run `adb kill-server && adb devices`.
EOF
    exit 1
    ;;
  *)
    err "Device $SERIAL is in an unusable state: $(trim_ws "$STATE" | cut -d' ' -f1)"
    die "Accept the USB debugging prompt / reconnect the cable and re-run."
    ;;
esac

if ! adb -s "$SERIAL" reverse tcp:"$PORT" tcp:"$PORT" >/dev/null 2>&1; then
  die "adb reverse failed — reconnect the USB cable, accept the prompt, and re-run."
fi
ok "adb reverse tcp:$PORT tcp:$PORT active for $SERIAL."
info "On the phone: open Chrome and go to  localhost:$PORT  (keep the cable connected)."
info "Starting: npm run preview -- --port $PORT --strictPort  (Ctrl+C stops cleanly)"

stop_preview() {
  echo
  info "Preview stopped. adb reverse stays active until you unplug the phone or run: adb reverse --remove tcp:$PORT tcp:$PORT"
  exit 130
}
trap stop_preview INT TERM
( cd -- "$ROOT" && npm run preview -- --port "$PORT" --strictPort )