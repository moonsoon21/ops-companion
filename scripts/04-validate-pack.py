#!/usr/bin/env python3
"""Step 4 — validate a unit-data pack against the exact src/ contract.

Pure Python stdlib (zero pip installs). Exit 0 only when 0 errors.
By default messages use indices/categories/counts only — pass --verbose to
print offending tag IDs and stray file names for local debugging.
"""

import argparse
import json
import math
import os
import posixpath
import re
import struct
import sys

SHEET_TYPES = ("pid", "plot")
EQUIPMENT_TYPES = ("equipment", "instrument", "valve", "interlock")
TAG_STATUSES = ("active", "inactive", "dismantled")
FAIL_ACTIONS = ("FO", "FC", "FL")
VERIFICATION_STATUSES = ("source-unverified", "field-verified", "modified-in-field")
DIRECTIONS = ("from", "to")
REQUIRED_JSON = ("manifest.json", "tags.json", "interlocks.json", "legend.json")
MAX_PNG_WARN_BYTES = 5 * 1024 * 1024
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


class Report:
    def __init__(self, verbose=False):
        self.verbose = verbose
        self.errors = []
        self.warnings = []

    def error(self, message):
        self.errors.append(message)

    def warn(self, message):
        self.warnings.append(message)

    def label(self, text):
        return f" [{text}]" if self.verbose and text else ""


def reject_constant(token):
    raise ValueError(f"invalid JSON constant: {token}")


def load_pack_json(path, name, report):
    if not os.path.isfile(path):
        report.error(f"{name}: file is missing")
        return None
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh, parse_constant=reject_constant)
    except ValueError as exc:
        report.error(f"{name}: invalid JSON ({exc})")
    except OSError as exc:
        report.error(f"{name}: cannot be read ({exc.strerror or exc})")
    return None


def is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def is_finite(value):
    return is_number(value) and math.isfinite(value)


def is_coord(value):
    return is_finite(value) and 0 <= value <= 1


def is_non_empty_str(value):
    return isinstance(value, str) and value.strip() != ""


def is_string_list(value):
    return isinstance(value, list) and all(isinstance(item, str) for item in value)


def read_png_dimensions(path):
    with open(path, "rb") as fh:
        head = fh.read(24)
    if len(head) < 8 or head[:8] != PNG_SIGNATURE:
        return None, "does not have PNG magic bytes"
    if len(head) < 24 or head[12:16] != b"IHDR":
        return None, "has no IHDR chunk"
    return struct.unpack(">II", head[16:24]), None


def parse_vite_caps(repo):
    cfg = os.path.join(repo, "vite.config.ts")
    if not os.path.isfile(cfg):
        return None, None, "vite.config.ts not found — cache-cap checks skipped"
    with open(cfg, encoding="utf-8") as fh:
        text = fh.read()
    max_entries = None
    anchor = re.search(r"cacheName:\s*['\"]drawings-v1['\"]", text)
    if anchor:
        match = re.search(r"maxEntries:\s*(\d+)", text[anchor.end() :])
        if match:
            max_entries = int(match.group(1))
    if max_entries is None:
        match = re.search(r"maxEntries:\s*(\d+)", text)
        if match:
            max_entries = int(match.group(1))
    max_file = None
    match = re.search(r"maximumFileSizeToCacheInBytes:\s*([0-9\s*]+)", text)
    if match:
        total = 1
        valid = True
        for part in match.group(1).split("*"):
            part = part.strip()
            if not part.isdigit():
                valid = False
                break
            total *= int(part)
        if valid:
            max_file = total
    problems = []
    if max_entries is None:
        problems.append("could not parse drawings-v1 maxEntries from vite.config.ts")
    if max_file is None:
        problems.append("could not parse maximumFileSizeToCacheInBytes from vite.config.ts")
    return max_entries, max_file, ("; ".join(problems) if problems else None)
def validate_manifest(manifest, pack_dir, max_entries, report):
    if not isinstance(manifest, dict):
        report.error("manifest.json: must be a JSON object")
        return set()
    for field in ("unitName", "unitCode", "sourceRev", "updatedAt"):
        if not isinstance(manifest.get(field), str):
            report.error(f"manifest.{field}: must be a string")
    coordinate_system = manifest.get("coordinateSystem")
    if (
        not isinstance(coordinate_system, dict)
        or not isinstance(coordinate_system.get("pid2d"), str)
        or not isinstance(coordinate_system.get("model3d"), str)
    ):
        report.error("manifest.coordinateSystem: must have string pid2d and model3d")
    units = manifest.get("units")
    if not isinstance(units, dict) or any(
        not isinstance(key, str) or not isinstance(value, str) for key, value in units.items()
    ):
        report.error("manifest.units: must be an object of string values")
    model3d = manifest.get("model3d")
    if model3d is not None:
        if (
            not isinstance(model3d, dict)
            or not is_non_empty_str(model3d.get("file"))
            or not isinstance(model3d.get("status"), str)
        ):
            report.error("manifest.model3d: must be null or { file, status }")

    sheets = manifest.get("sheets")
    if not isinstance(sheets, list):
        report.error("manifest.sheets: must be an array")
        return set()
    if len(sheets) == 0:
        report.error("manifest.sheets: is empty")

    drawings_real = os.path.realpath(os.path.join(pack_dir, "drawings"))
    seen_ids = {}
    valid_ids = set()
    for index, sheet in enumerate(sheets):
        prefix = f"manifest.sheets[{index}]"
        if not isinstance(sheet, dict):
            report.error(f"{prefix}: must be an object")
            continue
        sheet_id = sheet.get("id")
        if not is_non_empty_str(sheet_id):
            report.error(f"{prefix}.id: must be a non-empty string")
        elif sheet_id in seen_ids:
            report.error(f"{prefix}.id: duplicate of sheets[{seen_ids[sheet_id]}]")
        else:
            seen_ids[sheet_id] = index
            valid_ids.add(sheet_id)
        if not isinstance(sheet.get("title"), str):
            report.error(f"{prefix}.title: must be a string")
        if sheet.get("type") not in SHEET_TYPES:
            report.error(
                f"{prefix}.type: invalid (allowed: pid, plot; src/lib/sheets.ts hides any other type)"
            )
        if "section" in sheet and not is_non_empty_str(sheet["section"]):
            report.error(f"{prefix}.section: must be a non-empty string when present")

        rel = sheet.get("file")
        if not is_non_empty_str(rel):
            report.error(f"{prefix}.file: must be a non-empty string")
            continue
        if rel.startswith("/") or "\\" in rel:
            report.error(f"{prefix}.file: must be a relative forward-slash path under drawings/")
            continue
        norm = posixpath.normpath(rel)
        if norm != rel:
            report.error(f"{prefix}.file: path is not normalized (expected drawings/<name>.png)")
            continue
        if not norm.startswith("drawings/"):
            report.error(f"{prefix}.file: must live under drawings/")
            continue
        if not norm.lower().endswith(".png"):
            report.error(f"{prefix}.file: must have a .png extension")
            continue
        real = os.path.realpath(os.path.join(pack_dir, rel))
        try:
            inside = os.path.commonpath([real, drawings_real]) == drawings_real
        except ValueError:
            inside = False
        if not inside:
            report.error(f"{prefix}.file: escapes drawings/ (path traversal)")
            continue
        if not os.path.isfile(real):
            report.error(f"{prefix}.file: referenced PNG does not exist")
            continue
        dims, why = read_png_dimensions(real)
        if dims is None:
            report.error(f"{prefix}.file: {why}")
            continue
        width = sheet.get("width")
        height = sheet.get("height")
        width_ok = isinstance(width, int) and not isinstance(width, bool) and width > 0
        height_ok = isinstance(height, int) and not isinstance(height, bool) and height > 0
        if not width_ok:
            report.error(f"{prefix}.width: must be a positive integer")
        if not height_ok:
            report.error(f"{prefix}.height: must be a positive integer")
        if width_ok and height_ok and (width, height) != dims:
            report.error(
                f"{prefix}: dimension mismatch — manifest {width}x{height} vs PNG {dims[0]}x{dims[1]}"
            )

    if max_entries is not None and len(sheets) > max_entries:
        report.error(
            f"manifest.sheets: {len(sheets)} sheets exceed drawings-v1 maxEntries ({max_entries}) — bump vite.config.ts"
        )
    return valid_ids
REQUIRED_TAG_KEYS = (
    "tag", "altTags", "description", "equipmentType", "subtype", "status", "loop",
    "keywords", "service", "lineNumber", "hazards", "normalRange", "alarms",
    "interlocks", "failAction", "location", "sheets", "offPageLinks", "isolation",
    "sourceRev", "fieldNotes",
)
OPTIONAL_TAG_KEYS = ("verificationStatus", "parentTag", "quickChecks", "typicalRefs", "section")
KNOWN_TAG_KEYS = set(REQUIRED_TAG_KEYS) | set(OPTIONAL_TAG_KEYS)


def validate_tags(tags, sheet_ids, interlock_ids, report):
    if not isinstance(tags, list):
        report.error("tags.json: must be an array of tag records")
        return None
    stats = {"total": len(tags), "active": 0, "inactive": 0, "dismantled": 0, "pinned": 0, "unpinned": 0}
    seen = {}
    unknown_key_tags = 0

    for index, tag in enumerate(tags):
        prefix = f"tags[{index}]"
        if not isinstance(tag, dict):
            report.error(f"{prefix}: must be an object")
            continue
        raw_id = tag.get("tag")
        label = raw_id if isinstance(raw_id, str) else ""
        suffix = report.label(label)

        for key in REQUIRED_TAG_KEYS:
            if key not in tag:
                report.error(f"{prefix}{suffix}.{key}: required field is missing")
        extra = sorted(set(tag.keys()) - KNOWN_TAG_KEYS)
        if extra:
            unknown_key_tags += 1

        if not is_non_empty_str(raw_id):
            report.error(f"{prefix}{suffix}.tag: must be a non-empty string")
        elif raw_id in seen:
            report.error(f"{prefix}{suffix}: duplicate tag id (also at tags[{seen[raw_id]}])")
        else:
            seen[raw_id] = index

        if not isinstance(tag.get("description"), str):
            report.error(f"{prefix}{suffix}.description: must be a string")
        if tag.get("equipmentType") not in EQUIPMENT_TYPES:
            report.error(f"{prefix}{suffix}.equipmentType: invalid (equipment|instrument|valve|interlock)")
        if not isinstance(tag.get("subtype"), str):
            report.error(f"{prefix}{suffix}.subtype: must be a string")
        status = tag.get("status")
        if status not in TAG_STATUSES:
            report.error(f"{prefix}{suffix}.status: invalid (active|inactive|dismantled)")
        else:
            stats[status] += 1
        for key in ("loop", "service", "lineNumber", "fieldNotes"):
            value = tag.get(key)
            if value is not None and not isinstance(value, str):
                report.error(f"{prefix}{suffix}.{key}: must be a string or null")
        if not is_non_empty_str(tag.get("sourceRev")):
            report.error(f"{prefix}{suffix}.sourceRev: must be a non-empty string")
        fail_action = tag.get("failAction")
        if fail_action is not None and fail_action not in FAIL_ACTIONS:
            report.error(f"{prefix}{suffix}.failAction: invalid (FO|FC|FL|null)")
        for key in ("altTags", "keywords", "hazards"):
            if not is_string_list(tag.get(key)):
                report.error(f"{prefix}{suffix}.{key}: must be an array of strings")
        tag_interlocks = tag.get("interlocks")
        if not is_string_list(tag_interlocks):
            report.error(f"{prefix}{suffix}.interlocks: must be an array of strings")
        elif interlock_ids is not None:
            for ref_index, ref in enumerate(tag_interlocks):
                if ref not in interlock_ids:
                    report.error(
                        f"{prefix}{suffix}.interlocks[{ref_index}]: references an id missing from interlocks.json"
                    )
        normal_range = tag.get("normalRange")
        if normal_range is not None:
            if not isinstance(normal_range, dict):
                report.error(f"{prefix}{suffix}.normalRange: must be an object or null")
            else:
                for key in ("value", "min", "max"):
                    value = normal_range.get(key)
                    if value is not None and not is_finite(value):
                        report.error(f"{prefix}{suffix}.normalRange.{key}: must be a finite number or null")
                unit = normal_range.get("unit")
                if unit is not None and not isinstance(unit, str):
                    report.error(f"{prefix}{suffix}.normalRange.unit: must be a string or null")

        alarms = tag.get("alarms")
        if not isinstance(alarms, dict):
            report.error(f"{prefix}{suffix}.alarms: must be an object with LL, L, H, HH")
        else:
            for slot in ("LL", "L", "H", "HH"):
                if slot not in alarms:
                    report.error(f"{prefix}{suffix}.alarms.{slot}: required key is missing")
                    continue
                value = alarms.get(slot)
                if value is None or value == "HOLD":
                    continue
                if not is_finite(value):
                    report.error(
                        f"{prefix}{suffix}.alarms.{slot}: must be a finite number, \"HOLD\" or null"
                    )

        location = tag.get("location")
        if location is not None:
            if not isinstance(location, dict):
                report.error(f"{prefix}{suffix}.location: must be an object or null")
            else:
                for key in ("area", "elevation", "access"):
                    if not isinstance(location.get(key), str):
                        report.error(f"{prefix}{suffix}.location.{key}: must be a string")
                mesh = location.get("meshName")
                if mesh is not None and not isinstance(mesh, str):
                    report.error(f"{prefix}{suffix}.location.meshName: must be a string or null")
                coords = location.get("coords3d")
                if coords is not None:
                    if (
                        not isinstance(coords, list)
                        or len(coords) != 3
                        or any(not is_finite(item) for item in coords)
                    ):
                        report.error(f"{prefix}{suffix}.location.coords3d: must be [x, y, z] numbers or null")

        sheets = tag.get("sheets")
        if not isinstance(sheets, list):
            report.error(f"{prefix}{suffix}.sheets: must be an array")
        else:
            seen_sheet_ids = set()
            if len(sheets) == 0:
                stats["unpinned"] += 1
            else:
                stats["pinned"] += 1
            for ref_index, ref in enumerate(sheets):
                ref_prefix = f"{prefix}{suffix}.sheets[{ref_index}]"
                if not isinstance(ref, dict):
                    report.error(f"{ref_prefix}: must be an object")
                    continue
                sheet_id = ref.get("sheetId")
                if not is_non_empty_str(sheet_id):
                    report.error(f"{ref_prefix}.sheetId: must be a non-empty string")
                elif sheet_id not in sheet_ids:
                    report.error(f"{ref_prefix}.sheetId: references a sheet id missing from manifest.sheets")
                elif sheet_id in seen_sheet_ids:
                    report.error(f"{ref_prefix}.sheetId: duplicate sheet entry on the same tag")
                else:
                    seen_sheet_ids.add(sheet_id)
                if not is_coord(ref.get("x")):
                    report.error(f"{ref_prefix}.x: must be a finite number in [0, 1]")
                if not is_coord(ref.get("y")):
                    report.error(f"{ref_prefix}.y: must be a finite number in [0, 1]")
        links = tag.get("offPageLinks")
        if not isinstance(links, list):
            report.error(f"{prefix}{suffix}.offPageLinks: must be an array")
        else:
            for link_index, link in enumerate(links):
                link_prefix = f"{prefix}{suffix}.offPageLinks[{link_index}]"
                if not isinstance(link, dict):
                    report.error(f"{link_prefix}: must be an object")
                    continue
                if link.get("direction") not in DIRECTIONS:
                    report.error(f"{link_prefix}.direction: must be \"from\" or \"to\"")
                if not isinstance(link.get("label"), str):
                    report.error(f"{link_prefix}.label: must be a string")
                if link.get("sheetId") not in sheet_ids:
                    report.error(f"{link_prefix}.sheetId: references a sheet id missing from manifest.sheets")
                if not is_coord(link.get("x")) or not is_coord(link.get("y")):
                    report.error(f"{link_prefix}: x/y must be finite numbers in [0, 1]")

        isolation = tag.get("isolation")
        if isolation is not None:
            if not isinstance(isolation, dict):
                report.error(f"{prefix}{suffix}.isolation: must be an object or null")
            else:
                for key in ("upstream", "downstream", "bypass", "drain", "vent"):
                    if key not in isolation:
                        report.error(f"{prefix}{suffix}.isolation.{key}: required key is missing")
                    elif isolation.get(key) is not None and not isinstance(isolation.get(key), str):
                        report.error(f"{prefix}{suffix}.isolation.{key}: must be a string or null")

        if "verificationStatus" in tag and tag["verificationStatus"] not in VERIFICATION_STATUSES:
            report.error(f"{prefix}{suffix}.verificationStatus: invalid value")
        if "parentTag" in tag and tag["parentTag"] is not None and not isinstance(tag["parentTag"], str):
            report.error(f"{prefix}{suffix}.parentTag: must be a string or null")
        for key in ("quickChecks", "typicalRefs"):
            if key in tag and not is_string_list(tag[key]):
                report.error(f"{prefix}{suffix}.{key}: must be an array of strings")
        if "section" in tag and tag["section"] is not None and not isinstance(tag["section"], str):
            report.error(f"{prefix}{suffix}.section: must be a string or null")

    if unknown_key_tags:
        report.warn(f"{unknown_key_tags} tag record(s) carry unknown extra keys (ignored by src)")
    return stats
def validate_interlocks(interlocks, sheet_ids, report):
    if not isinstance(interlocks, list):
        report.error("interlocks.json: must be an array")
        return set()
    ids = set()
    for index, entry in enumerate(interlocks):
        prefix = f"interlocks[{index}]"
        if not isinstance(entry, dict):
            report.error(f"{prefix}: must be an object")
            continue
        ident = entry.get("id")
        if not is_non_empty_str(ident):
            report.error(f"{prefix}.id: must be a non-empty string")
        elif ident in ids:
            report.error(f"{prefix}.id: duplicate interlock id")
        else:
            ids.add(ident)
        if not isinstance(entry.get("trigger"), str):
            report.error(f"{prefix}.trigger: must be a string")
        if not isinstance(entry.get("voting"), str):
            report.error(f"{prefix}.voting: must be a string")
        if not is_string_list(entry.get("actions")):
            report.error(f"{prefix}.actions: must be an array of strings")
        source_sheet = entry.get("sourceSheet")
        if not is_non_empty_str(source_sheet):
            report.error(f"{prefix}.sourceSheet: must be a non-empty string")
        elif source_sheet not in sheet_ids:
            report.error(f"{prefix}.sourceSheet: references a sheet id missing from manifest.sheets")
    return ids


def validate_legend(legend, report):
    if not isinstance(legend, dict):
        report.error("legend.json: must be a JSON object")
        return None
    total = 0
    for key in ("fluids", "insulation", "isaPrefixes"):
        section = legend.get(key)
        if not isinstance(section, dict):
            report.error(f"legend.{key}: must be an object of string values")
            continue
        bad = False
        for map_key, map_value in section.items():
            if not is_non_empty_str(map_key) or not isinstance(map_value, str):
                bad = True
                break
        if bad:
            report.error(f"legend.{key}: must map non-empty string keys to string values")
        total += len(section)
    return total


def check_json_sizes(pack_dir, max_file, report):
    sizes = {}
    for name in REQUIRED_JSON:
        path = os.path.join(pack_dir, name)
        if not os.path.isfile(path):
            continue
        try:
            size = os.path.getsize(path)
        except OSError:
            continue
        sizes[name] = size
        if max_file is not None and size > max_file:
            report.error(
                f"{name}: {size / 1048576:.2f} MiB exceeds maximumFileSizeToCacheInBytes "
                f"({max_file / 1048576:.2f} MiB) — precaching would skip it"
            )
    return sizes


def audit_files(pack_dir, manifest, report):
    allowed_top = {"manifest.json", "tags.json", "interlocks.json", "legend.json", "drawings", "models"}
    referenced = set()
    if isinstance(manifest, dict) and isinstance(manifest.get("sheets"), list):
        for sheet in manifest["sheets"]:
            if isinstance(sheet, dict) and isinstance(sheet.get("file"), str):
                referenced.add(posixpath.normpath(sheet["file"]))

    stray_top = sorted(entry for entry in os.listdir(pack_dir) if entry not in allowed_top)
    non_png = []
    unreferenced = []
    big_pngs = []
    drawings_dir = os.path.join(pack_dir, "drawings")
    if os.path.isdir(drawings_dir):
        for root, _dirs, files in os.walk(drawings_dir):
            for name in sorted(files):
                full = os.path.join(root, name)
                rel = posixpath.join("drawings", os.path.relpath(full, drawings_dir).replace(os.sep, "/"))
                if not name.lower().endswith(".png"):
                    non_png.append(rel)
                    continue
                if rel not in referenced:
                    unreferenced.append(rel)
                try:
                    size = os.path.getsize(full)
                except OSError:
                    continue
                if size > MAX_PNG_WARN_BYTES:
                    big_pngs.append((rel, size))
    models_dir = os.path.join(pack_dir, "models")
    if os.path.isdir(models_dir):
        for root, _dirs, files in os.walk(models_dir):
            for name in sorted(files):
                if not name.lower().endswith(".glb"):
                    full = os.path.join(root, name)
                    non_png.append(posixpath.join("models", os.path.relpath(full, models_dir).replace(os.sep, "/")))

    if stray_top:
        listed = ", ".join(stray_top) if report.verbose else "use --verbose to list"
        report.warn(f"{len(stray_top)} stray entr(y/ies) at the pack root (not copied by the build): {listed}")
    if non_png:
        listed = ", ".join(non_png) if report.verbose else "use --verbose to list"
        report.warn(f"{len(non_png)} non-pack file(s) inside drawings/models (ignored): {listed}")
    if unreferenced:
        listed = ", ".join(unreferenced) if report.verbose else "use --verbose to list"
        report.warn(f"{len(unreferenced)} PNG(s) in drawings/ are not referenced by manifest.sheets: {listed}")
    for rel, size in big_pngs:
        report.warn(f"{rel}: {size / 1048576:.2f} MiB PNG (> 5 MiB; consider pngquant to shrink it)")
def main():
    parser = argparse.ArgumentParser(
        description="Validate a unit-data pack against the exact src/ contract (stdlib only).",
    )
    parser.add_argument("pack_dir", help="pack directory (contains manifest/tags/interlocks/legend + drawings/)")
    parser.add_argument(
        "--repo",
        default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        help="repository root used to read vite.config.ts caps (default: repo of this script)",
    )
    parser.add_argument("--verbose", action="store_true", help="print offending tag IDs and file names")
    args = parser.parse_args()

    pack_dir = os.path.abspath(os.path.expanduser(args.pack_dir))
    repo = os.path.abspath(os.path.expanduser(args.repo))
    report = Report(verbose=args.verbose)

    if not os.path.isdir(pack_dir):
        print(f"error: pack dir not found: {pack_dir}", file=sys.stderr)
        return 1

    max_entries, max_file, vite_problem = parse_vite_caps(repo)
    if vite_problem:
        report.warn(vite_problem)

    manifest = load_pack_json(os.path.join(pack_dir, "manifest.json"), "manifest.json", report)
    tags = load_pack_json(os.path.join(pack_dir, "tags.json"), "tags.json", report)
    interlocks = load_pack_json(os.path.join(pack_dir, "interlocks.json"), "interlocks.json", report)
    legend = load_pack_json(os.path.join(pack_dir, "legend.json"), "legend.json", report)

    sheet_ids = validate_manifest(manifest, pack_dir, max_entries, report) if manifest is not None else set()
    interlock_ids = (
        validate_interlocks(interlocks, sheet_ids, report) if interlocks is not None else None
    )
    tag_stats = (
        validate_tags(tags, sheet_ids, interlock_ids, report) if tags is not None else None
    )
    legend_count = validate_legend(legend, report) if legend is not None else None
    audit_files(pack_dir, manifest, report)
    sizes = check_json_sizes(pack_dir, max_file, report)

    print(f"Pack: {pack_dir}")
    if isinstance(manifest, dict):
        sheets = manifest.get("sheets") if isinstance(manifest.get("sheets"), list) else []
        by_type = {}
        for sheet in sheets:
            if isinstance(sheet, dict):
                key = sheet.get("type") if isinstance(sheet.get("type"), str) else "?"
                by_type[key] = by_type.get(key, 0) + 1
        type_text = ", ".join(f"{key}: {value}" for key, value in sorted(by_type.items()))
        cap_text = f" / maxEntries {max_entries}" if max_entries is not None else ""
        print(f"Sheets: {len(sheets)}{cap_text} ({type_text or 'none'})")
    if tag_stats is not None:
        print(
            f"Tags: {tag_stats['total']} (active {tag_stats['active']}, inactive {tag_stats['inactive']}, "
            f"dismantled {tag_stats['dismantled']}; pinned {tag_stats['pinned']}, unpinned {tag_stats['unpinned']})"
        )
    if interlock_ids is not None:
        print(f"Interlocks: {len(interlock_ids)}")
    if legend_count is not None:
        print(f"Legend entries: {legend_count}")
    if sizes:
        limit_text = f" / limit {max_file / 1048576:.2f} MiB" if max_file is not None else ""
        size_text = ", ".join(f"{name} {size / 1024:.1f} KiB" for name, size in sizes.items())
        print(f"JSON sizes: {size_text}{limit_text}")
    print(f"Errors: {len(report.errors)} | Warnings: {len(report.warnings)}")
    for message in report.errors:
        print(f"  ERROR   {message}")
    for message in report.warnings:
        print(f"  WARNING {message}")
    if report.errors:
        print("RESULT: FAIL")
        return 1
    print("RESULT: PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())