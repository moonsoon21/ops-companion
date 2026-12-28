#!/usr/bin/env python3
"""Step 5 — merge field pin overrides (and optionally custom tags) from an
exported Ops Companion backup JSON back into tags.json.

The backup contract mirrors src/lib/backup.ts (format "ops-companion-backup",
version 1, data.{settings,recents,pinned,pinOverrides,fieldNotes,photos,customTags}).
Pure Python stdlib; the original tags.json is copied to --backup-dir OUTSIDE
the pack dir before any write, and 04-validate-pack.py runs afterwards.
"""

import argparse
import datetime as dt
import json
import math
import os
import re
import shutil
import subprocess
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(SCRIPT_DIR)
VALIDATOR = os.path.join(SCRIPT_DIR, "04-validate-pack.py")

BACKUP_FORMAT = "ops-companion-backup"
BACKUP_VERSION = 1
DATA_KEYS = ("settings", "recents", "pinned", "pinOverrides", "fieldNotes", "photos", "customTags")
EQUIPMENT_TYPES = ("equipment", "instrument", "valve", "interlock")
TAG_STATUSES = ("active", "inactive", "dismantled")


def fail(message):
    print(f"error: {message}", file=sys.stderr)
    raise SystemExit(1)


def reject_constant(token):
    raise ValueError(f"invalid JSON constant: {token}")


def clean_path_arg(value):
    text = (value or "").strip()
    while len(text) >= 2 and text[0] == text[-1] and text[0] in "\"'":
        text = text[1:-1].strip()
    text = text.replace("\\ ", " ").replace("\\&", "&")
    if text == "~":
        text = os.path.expanduser("~")
    elif text.startswith("~/"):
        text = os.path.expanduser("~") + text[1:]
    return text


def is_record(value):
    return isinstance(value, dict)


def is_finite(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def is_coord(value):
    return is_finite(value) and 0 <= value <= 1


def non_empty_str(value):
    return isinstance(value, str) and value.strip() != ""


def optional_text(value):
    return value.strip() if isinstance(value, str) and value.strip() != "" else None


def normalize_custom_tag_id(raw):
    """Same rule as src/lib/effectiveTags.ts normalizeCustomTagId."""
    return re.sub(r"\s+", "-", str(raw).strip().upper())[:32]


def load_json(path, what):
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh, parse_constant=reject_constant)
    except FileNotFoundError:
        fail(f"{what} not found: {path}")
    except ValueError as exc:
        fail(f"{what} is not valid JSON: {exc}")
def validate_backup(raw):
    """Validate the backup structure like src/lib/backup.ts parseBackup."""
    if not is_record(raw):
        fail("backup file must contain a JSON object")
    if raw.get("format") != BACKUP_FORMAT:
        fail("not an Ops Companion backup — the file has no valid format marker")
    if raw.get("version") != BACKUP_VERSION:
        fail(f"unsupported backup version: {raw.get('version')!r} (expected {BACKUP_VERSION})")
    data = raw.get("data")
    if not is_record(data):
        fail("the backup is missing its data object")
    for key in DATA_KEYS:
        if not isinstance(data.get(key), list):
            fail(f"the backup is missing data.{key}")

    for index, row in enumerate(data["settings"]):
        if not is_record(row) or not non_empty_str(row.get("key")):
            fail(f"data.settings[{index}] is invalid")
        if row["key"] == "theme" and row.get("value") not in ("night", "day"):
            fail(f"data.settings[{index}] has an invalid theme value")
        if row["key"] == "includeInactivePins" and not isinstance(row.get("value"), bool):
            fail(f"data.settings[{index}] has an invalid includeInactivePins value")

    for index, row in enumerate(data["recents"]):
        if not is_record(row) or not non_empty_str(row.get("tag")) or not is_finite(row.get("lastViewedAt")):
            fail(f"data.recents[{index}] is invalid")
    for index, row in enumerate(data["pinned"]):
        if not is_record(row) or not non_empty_str(row.get("tag")) or not is_finite(row.get("pinnedAt")):
            fail(f"data.pinned[{index}] is invalid")
    for index, row in enumerate(data["fieldNotes"]):
        if (
            not is_record(row)
            or not non_empty_str(row.get("tag"))
            or not non_empty_str(row.get("note"))
            or not is_finite(row.get("updatedAt"))
        ):
            fail(f"data.fieldNotes[{index}] is invalid")

    pin_overrides = []
    for index, row in enumerate(data["pinOverrides"]):
        if (
            not is_record(row)
            or not non_empty_str(row.get("tag"))
            or not non_empty_str(row.get("sheetId"))
            or not is_coord(row.get("x"))
            or not is_coord(row.get("y"))
            or not is_finite(row.get("updatedAt"))
        ):
            fail(f"data.pinOverrides[{index}] is invalid (coordinates must be 0–1)")
        pin_overrides.append(
            {
                "tag": row["tag"].strip(),
                "sheetId": row["sheetId"].strip(),
                "x": row["x"],
                "y": row["y"],
                "updatedAt": row["updatedAt"],
            }
        )

    custom_tags = []
    for index, row in enumerate(data["customTags"]):
        if (
            not is_record(row)
            or not non_empty_str(row.get("tag"))
            or not non_empty_str(row.get("description"))
            or row.get("equipmentType") not in EQUIPMENT_TYPES
            or row.get("status") not in TAG_STATUSES
            or not non_empty_str(row.get("sheetId"))
            or not is_coord(row.get("x"))
            or not is_coord(row.get("y"))
            or not is_finite(row.get("createdAt"))
            or not is_finite(row.get("updatedAt"))
        ):
            fail(f"data.customTags[{index}] is invalid")
        custom_tags.append(
            {
                "tag": row["tag"].strip(),
                "description": row["description"].strip(),
                "equipmentType": row["equipmentType"],
                "status": row["status"],
                "sheetId": row["sheetId"].strip(),
                "x": row["x"],
                "y": row["y"],
                "loop": optional_text(row.get("loop")),
                "service": optional_text(row.get("service")),
                "lineNumber": optional_text(row.get("lineNumber")),
                "createdAt": row["createdAt"],
                "updatedAt": row["updatedAt"],
            }
        )

    for index, row in enumerate(data["photos"]):
        if (
            not is_record(row)
            or not non_empty_str(row.get("id"))
            or not non_empty_str(row.get("tag"))
            or not is_finite(row.get("width"))
            or not is_finite(row.get("height"))
            or row["width"] <= 0
            or row["height"] <= 0
            or not is_finite(row.get("createdAt"))
        ):
            fail(f"data.photos[{index}] is invalid")
    return {"pinOverrides": pin_overrides, "customTags": custom_tags}


def merge_overrides(tags, overrides, local_ids, local_ids_norm, sheet_ids):
    counts = {"applied": 0, "appended": 0, "skipped_local": 0, "unknown_tags": 0, "unknown_sheets": 0}
    by_id = {}
    for index, tag in enumerate(tags):
        if is_record(tag) and isinstance(tag.get("tag"), str) and tag["tag"] not in by_id:
            by_id[tag["tag"]] = index

    for row in overrides:
        tag_id = row["tag"]
        index = by_id.get(tag_id)
        if index is None:
            if tag_id in local_ids or normalize_custom_tag_id(tag_id) in local_ids_norm:
                counts["skipped_local"] += 1
            else:
                counts["unknown_tags"] += 1
            continue
        tag = tags[index]
        sheets = tag.get("sheets")
        if not isinstance(sheets, list):
            sheets = []
            tag["sheets"] = sheets
        sheet_id = row["sheetId"]
        existing = None
        for ref in sheets:
            if is_record(ref) and ref.get("sheetId") == sheet_id:
                existing = ref
                break
        if existing is not None:
            existing["x"] = row["x"]
            existing["y"] = row["y"]
            counts["applied"] += 1
            continue
        if sheet_id not in sheet_ids:
            counts["unknown_sheets"] += 1
            continue
        sheets.append({"sheetId": sheet_id, "x": row["x"], "y": row["y"]})
        counts["applied"] += 1
        counts["appended"] += 1
    return counts


def promote_custom_tags(tags, custom_tags, sheet_ids):
    counts = {"promoted": 0, "duplicates": 0, "unknown_sheet": 0}
    existing = set()
    for tag in tags:
        if is_record(tag) and isinstance(tag.get("tag"), str):
            existing.add(tag["tag"])
            existing.add(normalize_custom_tag_id(tag["tag"]))
    for row in custom_tags:
        new_id = normalize_custom_tag_id(row["tag"])
        if not new_id or new_id in existing:
            counts["duplicates"] += 1
            continue
        if row["sheetId"] in sheet_ids:
            sheets = [{"sheetId": row["sheetId"], "x": row["x"], "y": row["y"]}]
        else:
            sheets = []
            counts["unknown_sheet"] += 1
        record = {
            "tag": new_id,
            "altTags": [],
            "description": row["description"],
            "equipmentType": row["equipmentType"],
            "subtype": "Local tag",
            "status": row["status"],
            "loop": row["loop"],
            "keywords": [],
            "service": row["service"],
            "lineNumber": row["lineNumber"],
            "hazards": [],
            "normalRange": None,
            "alarms": {"LL": None, "L": None, "H": None, "HH": None},
            "interlocks": [],
            "failAction": None,
            "location": None,
            "sheets": sheets,
            "offPageLinks": [],
            "isolation": None,
            "sourceRev": "LOCAL",
            "fieldNotes": None,
            "verificationStatus": "source-unverified",
        }
        tags.append(record)
        existing.add(new_id)
        counts["promoted"] += 1
    return counts
def write_tags_atomic(path, tags):
    directory = os.path.dirname(path) or "."
    temp_path = os.path.join(directory, "." + os.path.basename(path) + ".tmp")
    try:
        with open(temp_path, "w", encoding="utf-8") as fh:
            json.dump(tags, fh, indent=2, ensure_ascii=False, allow_nan=False)
            fh.write("\n")
        os.replace(temp_path, path)
    finally:
        if os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except OSError:
                pass


def save_backup_copy(tags_path, backup_dir):
    os.makedirs(backup_dir, exist_ok=True)
    stamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    target = os.path.join(backup_dir, f"tags-{stamp}.json")
    counter = 2
    while os.path.exists(target):
        target = os.path.join(backup_dir, f"tags-{stamp}-{counter}.json")
        counter += 1
    shutil.copy2(tags_path, target)
    return target


def main():
    parser = argparse.ArgumentParser(
        description="Merge exported backup pinOverrides (/ customTags) into tags.json.",
    )
    parser.add_argument("--backup", required=True, help="exported ops-companion-backup JSON")
    parser.add_argument("--pack", required=True, help="pack directory (manifest.json + tags.json)")
    parser.add_argument(
        "--backup-dir",
        default=os.path.join(REPO_ROOT, "backups"),
        help="where to copy the original tags.json (must be OUTSIDE the pack dir)",
    )
    parser.add_argument("--dry-run", action="store_true", help="report counts, write nothing")
    parser.add_argument(
        "--promote-custom-tags",
        action="store_true",
        help="also convert backup customTags into tags.json records (source-unverified)",
    )
    args = parser.parse_args()

    backup_path = clean_path_arg(args.backup)
    pack_dir = os.path.abspath(clean_path_arg(args.pack))
    backup_dir = os.path.abspath(clean_path_arg(args.backup_dir))
    if not os.path.isdir(pack_dir):
        fail(f"pack dir not found: {pack_dir}")

    tags_path = os.path.join(pack_dir, "tags.json")
    manifest_path = os.path.join(pack_dir, "manifest.json")
    if not os.path.isfile(tags_path):
        fail(f"pack tags.json not found: {tags_path}")
    if not os.path.isfile(manifest_path):
        fail(f"pack manifest.json not found: {manifest_path}")

    pack_real = os.path.realpath(pack_dir)
    backup_real = os.path.realpath(backup_dir)
    try:
        backup_inside_pack = os.path.commonpath([backup_real, pack_real]) == pack_real
    except ValueError:
        backup_inside_pack = False
    if backup_inside_pack:
        fail("--backup-dir must be OUTSIDE the pack dir so real-unit-data stays clean")

    raw_backup = load_json(backup_path, "backup file")
    parsed = validate_backup(raw_backup)

    manifest = load_json(manifest_path, "manifest.json")
    if not is_record(manifest) or not isinstance(manifest.get("sheets"), list):
        fail("pack manifest.json has no sheets[] array")
    sheet_ids = {
        sheet["id"]
        for sheet in manifest["sheets"]
        if is_record(sheet) and isinstance(sheet.get("id"), str)
    }
    tags = load_json(tags_path, "tags.json")
    if not isinstance(tags, list):
        fail("pack tags.json must be an array of tag records")

    local_ids = {row["tag"] for row in parsed["customTags"]}
    local_ids_norm = {normalize_custom_tag_id(row["tag"]) for row in parsed["customTags"]}
    counts = merge_overrides(tags, parsed["pinOverrides"], local_ids, local_ids_norm, sheet_ids)
    promote_counts = None
    if args.promote_custom_tags:
        promote_counts = promote_custom_tags(tags, parsed["customTags"], sheet_ids)

    print(
        f"applied: {counts['applied']} | appended_sheet_entries: {counts['appended']} | "
        f"skipped_local: {counts['skipped_local']} | unknown_tags: {counts['unknown_tags']} | "
        f"unknown_sheets: {counts['unknown_sheets']}"
    )
    if promote_counts is not None:
        print(
            f"promoted_custom_tags: {promote_counts['promoted']} | "
            f"duplicate_custom_tags: {promote_counts['duplicates']} | "
            f"custom_tags_with_unknown_sheet: {promote_counts['unknown_sheet']}"
        )

    if args.dry_run:
        print("dry-run: nothing written (no backup copy, no validation).")
        return 0

    copy_path = save_backup_copy(tags_path, backup_dir)
    print(f"Original tags.json saved to: {copy_path}")
    write_tags_atomic(tags_path, tags)
    print(f"Updated: {tags_path}")

    if not os.path.isfile(VALIDATOR):
        print("warning: 04-validate-pack.py not found — skipping validation", file=sys.stderr)
        return 0
    result = subprocess.run([sys.executable, VALIDATOR, pack_dir, "--repo", REPO_ROOT], check=False)
    return result.returncode


if __name__ == "__main__":
    sys.exit(main())