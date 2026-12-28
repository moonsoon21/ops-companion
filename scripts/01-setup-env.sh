#!/usr/bin/env bash
# Step 1 — check local tools and prepare a lightweight venv for Excel inputs.
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "$SCRIPT_DIR/lib/common.sh"

VENV="${OPS_VENV:-$HOME/Documents/unit10-private/.venv}"
WITH_XLSB=0
WITH_PANDAS=0
CHECK_ONLY=0

usage() {
  cat <<'EOF'
Usage: scripts/01-setup-env.sh [options]

Checks pdftoppm, pdfinfo, python3, node, npm, adb and optional pngquant, then
creates/reuses a lightweight Python venv that installs ONLY the Excel extras:
  openpyxl            (always, for .xlsx)
  pyxlsb              (with --with-xlsb, for .xlsb)
  pandas + Pillow     (only with --with-pandas)

CSV spreadsheets need none of these: the converter is stdlib-only for CSV/JSON.

Options:
  --venv PATH     venv directory (default: ~/Documents/unit10-private/.venv)
  --with-xlsb     also install pyxlsb (.xlsb support)
  --with-pandas   also install pandas + Pillow (off by default)
  --check-only    only report tools and the venv plan; create nothing
  -h, --help      show this help
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --venv)
      [[ $# -ge 2 ]] || die "--venv needs a path"
      VENV="$(sanitize_path "$2")"
      shift 2
      ;;
    --with-xlsb)
      WITH_XLSB=1
      shift
      ;;
    --with-pandas)
      WITH_PANDAS=1
      shift
      ;;
    --check-only)
      CHECK_ONLY=1
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      err "Unknown option: $1"
      usage
      exit 2
      ;;
  esac
done

VENV="$(abs_path "$(sanitize_path "$VENV")")"

MISSING_PKGS=()
check_tool() {
  local cmd="$1" pkg="$2"
  if command -v "$cmd" >/dev/null 2>&1; then
    ok "$(printf '%-9s %s' "$cmd" "$(command -v "$cmd")")"
  else
    warn "$(printf '%-9s MISSING (apt package: %s)' "$cmd" "$pkg")"
    MISSING_PKGS+=("$pkg")
  fi
}

info "Checking required tools..."
check_tool pdftoppm poppler-utils
check_tool pdfinfo poppler-utils
check_tool python3 python3
check_tool node nodejs
check_tool npm npm
check_tool adb adb

if command -v pngquant >/dev/null 2>&1; then
  ok "$(printf '%-9s %s' "pngquant" "$(command -v pngquant) (optional)")"
else
  warn "$(printf '%-9s MISSING (optional — only used to shrink large PNGs: sudo apt-get install -y pngquant)' "pngquant")"
fi

if command -v python3 >/dev/null 2>&1 && ! python3 -c 'import venv, ensurepip' >/dev/null 2>&1; then
  warn "python3 venv/ensurepip module MISSING (apt package: python3-venv)"
  MISSING_PKGS+=("python3-venv")
fi

if [[ ${#MISSING_PKGS[@]} -gt 0 ]]; then
  # Deduplicate package names, keep first-seen order.
  UNIQUE_PKGS="$(printf '%s\n' "${MISSING_PKGS[@]}" | awk '!seen[$0]++' | paste -sd' ' -)"
  warn "Missing tools. Install them with:"
  printf '  sudo apt-get update && sudo apt-get install -y %s\n' "$UNIQUE_PKGS"
  if (( CHECK_ONLY == 0 )); then
    die "Required tools are missing — install the packages above and re-run."
  fi
fi

if (( CHECK_ONLY )); then
  info "Check-only mode: no venv created, nothing installed."
  info "Planned venv: $VENV"
  info "Planned packages: openpyxl$([[ $WITH_XLSB == 1 ]] && printf ' pyxlsb')$([[ $WITH_PANDAS == 1 ]] && printf ' pandas Pillow')"
  exit 0
fi

if [[ -x "$VENV/bin/python" ]]; then
  info "Reusing venv: $VENV"
else
  info "Creating lightweight venv: $VENV"
  mkdir -p -- "$(dirname -- "$VENV")"
  if ! python3 -m venv "$VENV"; then
    die "python3 -m venv failed. Install the venv module: sudo apt-get install -y python3-venv"
  fi
fi

"$VENV/bin/python" -m pip --version >/dev/null 2>&1 ||
  die "pip is unavailable inside $VENV (install python3-venv, then remove and re-create the venv)."

PKGS=(openpyxl)
if (( WITH_XLSB )); then PKGS+=(pyxlsb); fi
if (( WITH_PANDAS )); then PKGS+=(pandas Pillow); fi

info "Installing (venv only): ${PKGS[*]}"
if ! "$VENV/bin/python" -m pip install --disable-pip-version-check --quiet "${PKGS[@]}"; then
  die "pip install failed (offline?). CSV input works with stdlib only — re-run when packages are reachable."
fi

ok "Venv ready: $VENV"
"$VENV/bin/python" - <<'PY'
import importlib.util

for name in ("openpyxl", "pyxlsb", "pandas", "PIL"):
    found = importlib.util.find_spec(name) is not None
    print(f"  {name}: {'installed' if found else 'not installed'}")
PY
info "Use this interpreter for 03-convert-unit.py (the wizard auto-detects it)."
