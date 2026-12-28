#!/usr/bin/env bash
# Shared helpers for the local real-pack toolchain (pure Bash, zero deps).
# Sourced by scripts/01..07 and scripts/pack-wizard.sh.

# Repo root, resolved from this file's location (scripts/lib/common.sh).
if [[ -z "${OPS_REPO_ROOT:-}" ]]; then
  _ops_common_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
  OPS_REPO_ROOT="$(cd -- "$_ops_common_dir/../.." && pwd)"
  unset _ops_common_dir
fi
ROOT="$OPS_REPO_ROOT"

# Colors only when stdout is a TTY.
if [[ -t 1 ]]; then
  C_RESET=$'\033[0m'
  C_BOLD=$'\033[1m'
  C_RED=$'\033[31m'
  C_YEL=$'\033[33m'
  C_GRN=$'\033[32m'
  C_CYN=$'\033[36m'
else
  C_RESET=''
  C_BOLD=''
  C_RED=''
  C_YEL=''
  C_GRN=''
  C_CYN=''
fi

info() { printf '%s[info]%s %s\n' "$C_CYN" "$C_RESET" "$*"; }
ok() { printf '%s[ok]%s %s\n' "$C_GRN" "$C_RESET" "$*"; }
warn() { printf '%s[warn]%s %s\n' "$C_YEL" "$C_RESET" "$*" >&2; }
err() { printf '%s[error]%s %s\n' "$C_RED" "$C_RESET" "$*" >&2; }
die() {
  err "$*"
  exit 1
}

# Strip leading/trailing whitespace from a single argument.
trim_ws() {
  local s="$1"
  s="${s#"${s%%[![:space:]]*}"}"
  s="${s%"${s##*[![:space:]]}"}"
  printf '%s' "$s"
}

# Sanitize a pasted / quoted / drag-and-dropped path:
#   - trims whitespace, strips surrounding single/double quotes
#   - unescapes drag-and-drop backslash escapes for spaces and "&"
#   - expands a leading ~ to $HOME (only when followed by / or standing alone)
# Spaces and "&" elsewhere are preserved untouched.
sanitize_path() {
  local p
  p="$(trim_ws "$1")"
  while [[ ${#p} -ge 2 ]]; do
    case "$p" in
      \"*\") p="${p:1:${#p}-2}" ;;
      \'*\') p="${p:1:${#p}-2}" ;;
      *) break ;;
    esac
  done
  p="${p//\\ / }"
  p="${p//\\&/&}"
  p="$(trim_ws "$p")"
  while [[ ${#p} -ge 2 ]]; do
    case "$p" in
      \"*\") p="${p:1:${#p}-2}" ;;
      \'*\') p="${p:1:${#p}-2}" ;;
      *) break ;;
    esac
  done
  if [[ "$p" == "~" ]]; then
    p="$HOME"
  elif [[ "${p:0:2}" == "~/" ]]; then
    p="$HOME/${p:2}"
  fi
  printf '%s' "$p"
}

# Absolute path without requiring the target to exist.
abs_path() {
  local p="$1"
  if [[ -z "$p" ]]; then
    printf '%s' "$p"
    return 0
  fi
  if [[ "$p" != /* ]]; then
    p="$PWD/$p"
  fi
  if command -v python3 >/dev/null 2>&1; then
    python3 -c 'import os, sys; print(os.path.abspath(sys.argv[1]))' "$p"
  else
    printf '%s' "$p"
  fi
}

# Python interpreter for the spreadsheet converter: OPS_PYTHON override, then
# the lightweight venv created by 01-setup-env.sh, then system python3.
resolve_python() {
  if [[ -n "${OPS_PYTHON:-}" && -x "${OPS_PYTHON:-}" ]]; then
    printf '%s' "$OPS_PYTHON"
    return 0
  fi
  local venv_py="${OPS_VENV:-$HOME/Documents/unit10-private/.venv}/bin/python"
  if [[ -x "$venv_py" ]]; then
    printf '%s' "$venv_py"
    return 0
  fi
  if command -v python3 >/dev/null 2>&1; then
    command -v python3
    return 0
  fi
  return 1
}

# drawings-v1 runtime cache maxEntries parsed from vite.config.ts.
vite_max_entries() {
  local cfg="$ROOT/vite.config.ts"
  [[ -f "$cfg" ]] || return 1
  python3 - "$cfg" <<'PY'
import re
import sys

text = open(sys.argv[1], encoding="utf-8").read()
anchor = re.search(r"cacheName:\s*['\"]drawings-v1['\"]", text)
if anchor:
    match = re.search(r"maxEntries:\s*(\d+)", text[anchor.end():])
    if match:
        print(match.group(1))
        raise SystemExit(0)
match = re.search(r"maxEntries:\s*(\d+)", text)
if match:
    print(match.group(1))
    raise SystemExit(0)
raise SystemExit(1)
PY
}

# maximumFileSizeToCacheInBytes parsed from vite.config.ts (evaluates N * M * K).
vite_max_file_bytes() {
  local cfg="$ROOT/vite.config.ts"
  [[ -f "$cfg" ]] || return 1
  python3 - "$cfg" <<'PY'
import re
import sys

text = open(sys.argv[1], encoding="utf-8").read()
match = re.search(r"maximumFileSizeToCacheInBytes:\s*([0-9\s*]+)", text)
if not match:
    raise SystemExit(1)
total = 1
for part in match.group(1).split("*"):
    part = part.strip()
    if not part.isdigit():
        raise SystemExit(1)
    total *= int(part)
print(total)
PY
}
