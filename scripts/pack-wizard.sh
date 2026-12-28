#!/usr/bin/env bash
# Single interactive menu that launches steps 1-7 of the real-pack pipeline.
set -uo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "$SCRIPT_DIR/lib/common.sh"

DEFAULT_PACK="$ROOT/public/real-unit-data"
DEFAULT_MAP="$HOME/Documents/unit10-private/mapping.json"

read_line() {
  local label="$1" value=""
  if ! IFS= read -r -p "$label" value; then
    printf '\n'
    return 1
  fi
  printf '%s' "$value"
}

# prompt_default LABEL DEFAULT -> echoes the answer (default when blank).
prompt_default() {
  local label="$1" default="${2:-}" value
  if [[ -n "$default" ]]; then
    value="$(read_line "$label [$default]: ")" || return 1
    printf '%s' "${value:-$default}"
  else
    value="$(read_line "$label: ")" || return 1
    printf '%s' "$value"
  fi
}

# prompt_path LABEL DEFAULT -> sanitized path (quotes/whitespace/~/drag-drop escapes).
prompt_path() {
  local label="$1" default="${2:-}" value
  value="$(prompt_default "$label" "$default")" || return 1
  sanitize_path "$value"
}

confirm() {
  local label="$1" default="${2:-N}" value
  value="$(prompt_default "$label" "$default")" || return 1
  [[ "$value" =~ ^[Yy] ]]
}

pause_if_tty() {
  if [[ -t 0 ]]; then
    local _ignored
    read -r -p "Press Enter to continue..." _ignored || true
  fi
}

fail_note() {
  warn "Step failed — returning to the menu."
}

do_setup() {
  "$SCRIPT_DIR/01-setup-env.sh" || fail_note
}

do_rasterize() {
  local pdf out prefix from to scale stype manifest clean manifest_path args
  pdf="$(prompt_path "PDF path (drag & drop or paste)" "")" || return 0
  if [[ -z "$pdf" ]]; then
    warn "No PDF path given."
    return 0
  fi
  out="$(prompt_path "PNG output dir" "$DEFAULT_PACK/drawings")" || return 0
  prefix="$(prompt_default "Filename prefix (URL-safe)" "PID-10")" || return 0
  from="$(prompt_default "First page (blank = 1)" "")" || return 0
  to="$(prompt_default "Last page (blank = all pages)" "")" || return 0
  scale="$(prompt_default "Long-edge pixels (-scale-to)" "3500")" || return 0
  stype="$(prompt_default "Sheet type (pid|plot)" "pid")" || return 0
  clean=""
  if confirm "Remove prior ${prefix}-*.png before exporting?" "N"; then
    clean=1
  fi
  args=(--pdf "$pdf" --out "$out" --prefix "$prefix" --scale "$scale" --sheet-type "$stype")
  [[ -n "$from" ]] && args+=(--from "$from")
  [[ -n "$to" ]] && args+=(--to "$to")
  [[ -n "$clean" ]] && args+=(--clean-prefix)
  if confirm "Create/update starter manifest.json?" "Y"; then
    manifest_path="$(prompt_path "manifest.json path" "$DEFAULT_PACK/manifest.json")" || return 0
    [[ -n "$manifest_path" ]] && args+=(--manifest "$manifest_path")
  fi
  "$SCRIPT_DIR/02-rasterize-pdf.sh" "${args[@]}" || fail_note
}

do_spreadsheet() {
  local py sheet map_out
  py="$(resolve_python)" || {
    err "python3 not found."
    return 0
  }
  sheet="$(prompt_path "Spreadsheet path (CSV / XLSX / XLSB)" "")" || return 0
  if [[ -z "$sheet" ]]; then
    warn "No spreadsheet path given."
    return 0
  fi
  "$py" "$SCRIPT_DIR/03-convert-unit.py" --inspect "$sheet" || {
    fail_note
    return 0
  }
  if confirm "Generate an editable mapping.json now?" "Y"; then
    map_out="$(prompt_path "Mapping output path" "$DEFAULT_MAP")" || return 0
    "$py" "$SCRIPT_DIR/03-convert-unit.py" --init-map "$sheet" --out "$map_out" || fail_note
  fi
}

do_convert() {
  local py sheet mapping drawings pack interlocks legend args
  py="$(resolve_python)" || {
    err "python3 not found."
    return 0
  }
  sheet="$(prompt_path "Spreadsheet path (CSV / XLSX / XLSB)" "")" || return 0
  [[ -n "$sheet" ]] || {
    warn "No spreadsheet path given."
    return 0
  }
  mapping="$(prompt_path "mapping.json path" "$DEFAULT_MAP")" || return 0
  drawings="$(prompt_path "Drawings dir with *.png" "$DEFAULT_PACK/drawings")" || return 0
  pack="$(prompt_path "Output pack dir" "$DEFAULT_PACK")" || return 0
  interlocks="$(prompt_path "Interlocks JSON path (blank = generate starter)" "")" || return 0
  legend="$(prompt_path "Legend JSON path (blank = generate starter)" "")" || return 0
  args=(--input "$sheet" --map "$mapping" --drawings "$drawings" --out "$pack")
  [[ -n "$interlocks" ]] && args+=(--interlocks "$interlocks")
  [[ -n "$legend" ]] && args+=(--legend "$legend")
  "$py" "$SCRIPT_DIR/03-convert-unit.py" "${args[@]}" || fail_note
}

do_validate() {
  local pack
  pack="$(prompt_path "Pack dir to validate" "$DEFAULT_PACK")" || return 0
  python3 "$SCRIPT_DIR/04-validate-pack.py" "$pack" --repo "$ROOT" || fail_note
}
do_build() {
  local pack
  printf '\nReminder: keep Cline closed while dist/ holds real plant data.\n'
  confirm "Continue and build the real dist/ now?" "N" || {
    info "Cancelled."
    return 0
  }
  pack="$(prompt_path "Pack dir to build" "$DEFAULT_PACK")" || return 0
  "$SCRIPT_DIR/06-build-real.sh" "$pack" || fail_note
}

do_deploy() {
  "$SCRIPT_DIR/07-deploy-phone.sh" || fail_note
}

do_merge() {
  local py backup pack promote backup_dir args
  py="$(resolve_python)" || {
    err "python3 not found."
    return 0
  }
  backup="$(prompt_path "Exported backup JSON path (drag & drop or paste)" "")" || return 0
  [[ -n "$backup" ]] || {
    warn "No backup path given."
    return 0
  }
  pack="$(prompt_path "Pack dir whose tags.json gets updated" "$DEFAULT_PACK")" || return 0
  backup_dir="$(prompt_path "Backup dir for the original tags.json (outside the pack dir)" "$ROOT/backups")" || return 0
  args=(--backup "$backup" --pack "$pack" --backup-dir "$backup_dir")
  if confirm "Promote customTags from the backup into tags.json? (off by default)" "N"; then
    args+=(--promote-custom-tags)
  fi
  if confirm "Dry-run first (counts only, nothing written)?" "Y"; then
    "$py" "$SCRIPT_DIR/05-merge-pin-overrides.py" --dry-run "${args[@]}" || {
      fail_note
      return 0
    }
    confirm "Apply the merge for real now?" "Y" || {
      info "Stopped after dry-run."
      return 0
    }
  fi
  "$py" "$SCRIPT_DIR/05-merge-pin-overrides.py" "${args[@]}" || fail_note
}

do_clean() {
  if confirm "Clean dist/ AND rebuild it from the synthetic demo pack?" "Y"; then
    "$SCRIPT_DIR/07-deploy-phone.sh" --clean-dist --rebuild-demo || fail_note
  else
    "$SCRIPT_DIR/07-deploy-phone.sh" --clean-dist || fail_note
  fi
}

print_menu() {
  cat <<EOF

${C_BOLD}Ops Companion — real-pack wizard${C_RESET}
  1) Check tools & set up lightweight venv            (scripts/01-setup-env.sh)
  2) Rasterize PDF pages to PNGs (+ starter manifest) (scripts/02-rasterize-pdf.sh)
  3) Inspect spreadsheet headers / generate mapping   (scripts/03-convert-unit.py)
  4) Convert spreadsheet -> JSON pack & validate      (scripts/03-convert-unit.py)
  5) Validate existing pack                           (scripts/04-validate-pack.py)
  6) Build real dist/  (keep Cline closed)            (scripts/06-build-real.sh)
  7) Deploy dist/ to phone over USB                   (scripts/07-deploy-phone.sh)
  8) Merge pin overrides from an exported backup      (scripts/05-merge-pin-overrides.py)
  9) Clean real dist/ & rebuild synthetic demo        (scripts/07-deploy-phone.sh)
  q) Quit
EOF
}

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  printf 'Usage: scripts/pack-wizard.sh\n\n'
  print_menu
  exit 0
fi

while true; do
  print_menu
  if ! choice="$(read_line "Select 1-9 (q to quit): ")"; then
    printf '\n'
    break
  fi
  choice="$(trim_ws "$choice")"
  case "$choice" in
    1) do_setup ;;
    2) do_rasterize ;;
    3) do_spreadsheet ;;
    4) do_convert ;;
    5) do_validate ;;
    6) do_build ;;
    7) do_deploy ;;
    8) do_merge ;;
    9) do_clean ;;
    q | Q) break ;;
    "") ;;
    *) warn "Unknown choice: $choice" ;;
  esac
  pause_if_tty
done
info "Bye."