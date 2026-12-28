#!/usr/bin/env python3
"""Step 3 — convert a tag-register spreadsheet into the unit-data JSON pack.

Pure Python stdlib for JSON / CSV / PNG IHDR dimensions. openpyxl (.xlsx) and
pyxlsb (.xlsb) are imported lazily, only when such a file is actually read.
The emitted JSON matches the exact src/types/unitData.ts contract:

  manifest.json   unitName, unitCode, sourceRev, updatedAt, coordinateSystem,
                  units, sheets[] (id,title,type,file,width,height[,section]),
                  model3d
  tags.json       TagRecord[] (21 required keys + verificationStatus)
  interlocks.json { id, trigger, voting, actions[], sourceSheet }[]
  legend.json     { fluids, insulation, isaPrefixes }
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import math
import os
import re
import shutil
import struct
import subprocess
import sys
import unicodedata

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(SCRIPT_DIR)
VALIDATOR = os.path.join(SCRIPT_DIR, "04-validate-pack.py")

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
SHEET_TYPES = ("pid", "plot")
EQUIPMENT_TYPES = ("equipment", "instrument", "valve", "interlock")
TAG_STATUSES = ("active", "inactive", "dismantled")
FAIL_ACTIONS = ("FO", "FC", "FL")
VERIFICATION_STATUSES = ("source-unverified", "field-verified", "modified-in-field")

BLANK_TOKENS = {"", "nan", "nat", "none", "null", "n/a", "#n/a", "#na"}

# Every mappable TagRecord field, in schema order (dotted = nested object).
COLUMN_KEYS = [
    "tag",
    "altTags",
    "description",
    "equipmentType",
    "subtype",
    "status",
    "loop",
    "keywords",
    "service",
    "lineNumber",
    "hazards",
    "normalRange.value",
    "normalRange.min",
    "normalRange.max",
    "normalRange.unit",
    "alarms.LL",
    "alarms.L",
    "alarms.H",
    "alarms.HH",
    "interlocks",
    "failAction",
    "location.area",
    "location.elevation",
    "location.access",
    "sheets",
    "isolation.upstream",
    "isolation.downstream",
    "isolation.bypass",
    "isolation.drain",
    "isolation.vent",
    "sourceRev",
    "fieldNotes",
    "verificationStatus",
]

DEFAULT_COORDINATE_SYSTEM = {
    "pid2d": "normalized-0-to-1-top-left-origin",
    "model3d": "threejs-y-up-1-unit-eq-1-meter",
}


def fail(message):
    print(f"error: {message}", file=sys.stderr)
    raise SystemExit(1)


def reject_constant(token):
    raise ValueError(f"invalid JSON constant: {token}")


def load_json_file(path, what):
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh, parse_constant=reject_constant)
    except FileNotFoundError:
        fail(f"{what} not found: {path}")
    except ValueError as exc:
        fail(f"{what} is not valid JSON: {exc}")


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


def normalize_header(value):
    text = "" if value is None else str(value)
    text = unicodedata.normalize("NFKD", text)
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = text.lower().replace("n°", "n ")
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def is_blank(value):
    if value is None:
        return True
    if isinstance(value, float) and math.isnan(value):
        return True
    if isinstance(value, bool):
        return False
    if isinstance(value, str):
        return value.strip().lower() in BLANK_TOKENS
    return False


def cell_to_text(value):
    """Cell -> trimmed text, preserving leading zeros and dropping '.0' noise."""
    if is_blank(value):
        return None
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        if not math.isfinite(value):
            return None
        if value.is_integer():
            return str(int(value))
        return repr(value)
    if isinstance(value, dt.datetime):
        return value.isoformat(sep=" ")
    if isinstance(value, dt.date):
        return value.isoformat()
    text = str(value).strip()
    return text if text else None


def parse_number(value):
    """Finite number (int when integral) or None; 'HOLD' and junk -> None."""
    if is_blank(value) or isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        num = float(value)
        if not math.isfinite(num):
            return None
        return int(num) if num.is_integer() else num
    text = str(value).strip().replace("\u00a0", " ")
    if not text or text.upper() == "HOLD":
        return None
    candidate = text
    if "," in candidate and "." not in candidate:
        candidate = candidate.replace(",", ".")
    candidate = candidate.replace(" ", "")
    try:
        num = float(candidate)
    except ValueError:
        return None
    if not math.isfinite(num):
        return None
    return int(num) if num.is_integer() else num


def split_list(value, delimiters=";"):
    text = cell_to_text(value)
    if text is None:
        return []
    chars = set(delimiters or ";") | {";", "|"}
    pattern = "[" + re.escape("".join(sorted(chars))) + "]"
    return [part.strip() for part in re.split(pattern, text) if part.strip()]
def sniff_delimiter(sample):
    counts = {delim: sample.count(delim) for delim in (",", ";", "\t", "|")}
    best = max(counts, key=counts.get)
    return best if counts[best] > 0 else ","


def read_csv_rows(path):
    for encoding in ("utf-8-sig", "latin-1"):
        try:
            with open(path, "r", encoding=encoding, newline="") as fh:
                sample = fh.read(16384)
                fh.seek(0)
                reader = csv.reader(fh, delimiter=sniff_delimiter(sample))
                return [list(row) for row in reader]
        except UnicodeDecodeError:
            continue
    fail(f"could not decode CSV file: {path}")


def read_xlsx(path):
    try:
        import openpyxl
    except ImportError:
        fail(
            "openpyxl is required to read .xlsx files. Run scripts/01-setup-env.sh, "
            "then use its venv python (the wizard auto-detects it), or export the sheet as CSV."
        )
    workbook = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        return [
            (worksheet.title, [list(row) for row in worksheet.iter_rows(values_only=True)])
            for worksheet in workbook.worksheets
        ]
    finally:
        workbook.close()


def read_xlsb(path):
    try:
        from pyxlsb import open_workbook
    except ImportError:
        fail(
            "pyxlsb is required to read .xlsb files. Run scripts/01-setup-env.sh --with-xlsb "
            "and use its venv python, or export the sheet as CSV."
        )
    tables = []
    with open_workbook(path) as workbook:
        for name in workbook.sheets:
            with workbook.get_sheet(name) as sheet:
                tables.append((name, [[cell.v for cell in row] for row in sheet.rows()]))
    return tables


def load_tables(path):
    if not os.path.isfile(path):
        fail(f"spreadsheet not found: {path}")
    ext = os.path.splitext(path)[1].lower()
    if ext == ".csv":
        return [("(csv)", read_csv_rows(path))]
    if ext in (".xlsx", ".xlsm"):
        return read_xlsx(path)
    if ext == ".xlsb":
        return read_xlsb(path)
    if ext == ".xls":
        fail("legacy .xls is not supported — save it as .xlsx or .csv first.")
    fail(f"unsupported spreadsheet extension: {ext or '(none)'} (use .csv, .xlsx or .xlsb)")


def find_header_row(rows):
    for index, row in enumerate(rows):
        if any(not is_blank(cell) for cell in row):
            return index
    return 0


def pick_table(tables, sheet_name):
    if sheet_name:
        for name, rows in tables:
            if name == sheet_name:
                return name, rows
        fail(f"sheet not found in spreadsheet: {sheet_name}")
    for name, rows in tables:
        if rows and any(not is_blank(cell) for row in rows[:50] for cell in row):
            return name, rows
    return tables[0]


def header_texts(rows, header_index):
    if header_index >= len(rows):
        return []
    texts = [cell_to_text(cell) or "" for cell in rows[header_index]]
    while texts and texts[-1] == "":
        texts.pop()
    return texts


def png_dimensions(path):
    with open(path, "rb") as fh:
        head = fh.read(24)
    if len(head) < 24 or head[:8] != PNG_SIGNATURE or head[12:16] != b"IHDR":
        fail(f"not a valid PNG (bad signature/IHDR): {path}")
    return struct.unpack(">II", head[16:24])


def discover_drawings(drawings_dir):
    entries = []
    for name in sorted(os.listdir(drawings_dir)):
        path = os.path.join(drawings_dir, name)
        if os.path.isfile(path) and name.lower().endswith(".png"):
            width, height = png_dimensions(path)
            entries.append((name, width, height))
    return entries
# English + French header synonyms (matched after accent/case/space folding).
HEADER_SYNONYMS = {
    "tag": ["tag", "tag no", "tag number", "tag id", "tag code", "tag name", "tagno", "no tag",
            "numero tag", "numero de tag", "num tag", "repere", "repere no", "numero repere",
            "no repere", "identifiant", "identifiant tag", "ident", "code", "code tag", "id",
            "item", "item no", "equipment id", "equip id", "instrument id", "instrument tag", "rep"],
    "altTags": ["alt tag", "alt tags", "alias", "aliases", "alias tag", "tags alternatifs",
                "ancien tag", "old tag", "other tags", "autres tags", "synonyme", "synonymes"],
    "description": ["description", "designation", "designation equipement", "equipment description",
                    "equipment name", "nom equipement", "nom", "name", "libelle", "desc",
                    "service description", "description service", "description fonctionnelle",
                    "fonction", "function"],
    "equipmentType": ["equipment type", "type equipement", "type d equipement", "type", "categorie",
                      "category", "class", "classe", "famille", "family", "tag type"],
    "subtype": ["subtype", "sous type", "sous-type", "type detail", "type detaille", "detailed type",
                "type equip", "modele", "model", "specific type"],
    "status": ["status", "statut", "etat", "state", "operating status", "statut equipement"],
    "loop": ["loop", "loop no", "loop number", "loop id", "boucle", "boucle no", "numero boucle",
             "no boucle", "boucle reg", "asservissement", "reg loop"],
    "keywords": ["keywords", "keyword", "mots cles", "mot cles", "keywords list", "search keywords",
                 "tags recherche"],
    "service": ["service", "fluide", "fluid", "stream", "produit", "product", "service name",
                "service fluide", "fluid service", "process fluid"],
    "lineNumber": ["line", "line no", "line number", "line id", "piping line", "pipe line", "ligne",
                   "ligne no", "numero ligne", "no ligne", "n ligne", "conduite", "tuyauterie"],
    "hazards": ["hazards", "hazard", "risques", "risque", "dangers", "danger", "hazardous"],
    "normalRange.value": ["normal", "normal value", "valeur normale", "valeur", "operating value",
                          "valeur service", "valeur operatoire", "operating", "set",
                          "consigne normale", "normal setpoint"],
    "normalRange.min": ["min", "minimum", "mini", "normal min", "valeur min", "valeur minimale",
                        "plage min", "low normal", "normal low"],
    "normalRange.max": ["max", "maximum", "maxi", "normal max", "valeur max", "valeur maximale",
                        "plage max", "high normal", "normal high"],
    "normalRange.unit": ["unit", "units", "unite", "unites", "unit of measure", "uom", "echelle",
                         "unite de mesure"],
    "alarms.LL": ["ll", "l l", "low low", "lo lo", "lolo", "tres bas", "tres basse", "alarme ll",
                  "alarm ll", "consigne ll", "seuil ll", "trip ll", "setpoint ll", "ll setpoint"],
    "alarms.L": ["l", "low", "bas", "basse", "alarme l", "alarm l", "alarme basse", "consigne l",
                 "consigne basse", "seuil l", "seuil bas", "setpoint l", "setpoint low", "lo"],
    "alarms.H": ["h", "high", "haut", "haute", "alarme h", "alarm h", "alarme haute", "consigne h",
                 "consigne haute", "seuil h", "seuil haut", "setpoint h", "setpoint high", "hi"],
    "alarms.HH": ["hh", "h h", "high high", "hi hi", "hihi", "tres haut", "tres haute", "alarme hh",
                  "alarm hh", "consigne hh", "seuil hh", "trip hh", "setpoint hh", "hh setpoint"],
    "interlocks": ["interlocks", "interlock", "interlock id", "interlock ids", "interverrouillage",
                   "interverrouillages", "trip", "trips", "securite", "logic", "interlock logic"],
    "failAction": ["fail action", "fail", "fail position", "fail safe", "action defaillance",
                   "position defaut", "position securite", "position sur defaut"],
    "location.area": ["area", "zone", "secteur", "emplacement", "location", "localisation",
                      "area location", "zone localisation", "situation"],
    "location.elevation": ["elevation", "elev", "niveau", "niveau m", "deck", "etage", "hauteur",
                           "altitude"],
    "location.access": ["access", "acces", "voie d acces", "acces localisation", "access notes",
                        "commentaire acces", "chemin"],
    "sheets": ["sheet", "sheet id", "sheet no", "sheet number", "drawing", "drawing no",
               "drawing id", "drawing number", "dwg", "dwg no", "plan", "plan no", "plan id",
               "folio", "feuille", "feuille no", "planche", "pid", "pid no", "reference plan"],
    "isolation.upstream": ["upstream", "amont", "isolation amont", "upstream isolation",
                           "vanne amont", "source isolation"],
    "isolation.downstream": ["downstream", "aval", "isolation aval", "downstream isolation",
                             "vanne aval"],
    "isolation.bypass": ["bypass", "by pass", "bipasse", "derivation", "contournement",
                         "ligne de derivation"],
    "isolation.drain": ["drain", "purge", "vidange", "drain line", "point de purge"],
    "isolation.vent": ["vent", "event", "mise a l air", "purge air", "vent line"],
    "sourceRev": ["source rev", "source revision", "rev", "revision", "indice", "ind",
                  "rev no", "revision no", "indice plan", "plan rev"],
    "fieldNotes": ["field notes", "field note", "note", "notes", "remarque", "remarques",
                   "commentaire", "comment", "observation", "observations"],
    "verificationStatus": ["verification status", "verification", "statut verification",
                           "verification terrain", "verified", "field verified"],
}
def detect_columns(headers):
    """Case/accent/space-insensitive header matching (exact pass, then contains)."""
    norm = [normalize_header(header) for header in headers]
    result = {key: None for key in COLUMN_KEYS}
    used = set()
    for pass_kind in ("exact", "contains"):
        for key in COLUMN_KEYS:
            if result[key] is not None:
                continue
            syns = [normalize_header(s) for s in HEADER_SYNONYMS.get(key, [])]
            syns.append(normalize_header(key.split(".")[-1]))
            syns = [s for s in syns if s]
            for index, header in enumerate(norm):
                if index in used or not header:
                    continue
                if pass_kind == "exact":
                    if header in syns:
                        result[key] = index
                        used.add(index)
                        break
                elif any(len(s) >= 6 and (s in header or header in s) for s in syns):
                    result[key] = index
                    used.add(index)
                    break
    return {
        key: (headers[index].strip() if index is not None and headers[index] else None)
        for key, index in result.items()
    }


def cmd_inspect(spreadsheet):
    """Print ONLY sheet names, row counts and column headers (no cell values)."""
    tables = load_tables(spreadsheet)
    print(f"File: {os.path.basename(spreadsheet)}")
    for name, rows in tables:
        header_index = find_header_row(rows)
        headers = header_texts(rows, header_index)
        data_rows = sum(
            1
            for row in rows[header_index + 1 :]
            if any(not is_blank(cell) for cell in row)
        )
        print(f"Sheet: {name}")
        print(f"  header row (1-based): {header_index + 1}")
        print(f"  data rows: {data_rows}")
        print(f"  columns ({len(headers)}):")
        for position, header in enumerate(headers, start=1):
            print(f"    {position:>3}: {header if header else '(blank header)'}")
    print("Note: only sheet names, row counts and column headers are shown — no cell values.")


def cmd_init_map(spreadsheet, out_path):
    tables = load_tables(spreadsheet)
    table_name, rows = pick_table(tables, None)
    header_index = find_header_row(rows)
    headers = header_texts(rows, header_index)
    detected = detect_columns(headers)
    mapping = {
        "version": 1,
        "spreadsheet": {
            "sheet": None if table_name == "(csv)" else table_name,
            "header_row": header_index + 1,
            "data_start_row": header_index + 2,
        },
        "manifest": {
            "unitName": "Unit (edit unitName)",
            "unitCode": "UNIT-CODE",
            "sourceRev": "Rev0",
            "updatedAt": dt.date.today().isoformat(),
            "coordinateSystem": dict(DEFAULT_COORDINATE_SYSTEM),
            "units": {},
            "defaultSheetType": "pid",
            "sheetTypes": {},
        },
        "defaults": {
            "equipmentType": "equipment",
            "status": "active",
            "subtype": "",
            "verificationStatus": "source-unverified",
        },
        "listDelimiter": ";",
        "columns": {key: detected.get(key) for key in COLUMN_KEYS},
    }
    os.makedirs(os.path.dirname(out_path) or ".", exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as fh:
        json.dump(mapping, fh, indent=2, ensure_ascii=False, allow_nan=False)
        fh.write("\n")
    print(f"Wrote editable mapping: {out_path}")
    for key in COLUMN_KEYS:
        value = mapping["columns"][key]
        print(f"  {key:<24} -> {value if value else '(not mapped)'}")
    if not mapping["columns"]["tag"]:
        print("warning: no tag column auto-detected — edit mapping.json and set columns.tag.", file=sys.stderr)
    print("Edit mapping.json if a column was mis-detected; null leaves a field defaulted/empty.")
INSTRUMENT_PREFIXES = {
    "PT", "PI", "PV", "LT", "LV", "TI", "TT", "FT", "FV", "FIT", "LIT", "PIT", "TIT",
    "AT", "AI", "AV", "ZT", "ZI", "UV",
}
VALVE_PREFIXES = {"PSV", "PRV", "XV", "BV", "ESV", "BDV", "SDV", "GV", "MOV"}
TYPE_ALIASES = {
    "equipement": "equipment", "equipment": "equipment", "rotating": "equipment",
    "static": "equipment", "instrument": "instrument", "instruments": "instrument",
    "valve": "valve", "vanne": "valve", "soupape": "valve",
    "interlock": "interlock", "interlocks": "interlock", "interverrouillage": "interlock",
    "verrouillage": "interlock",
}
STATUS_ALIASES = {
    "active": "active", "actif": "active", "actif en service": "active", "en service": "active",
    "inactive": "inactive", "inactif": "inactive", "desactive": "inactive", "hors service": "inactive",
    "dismantled": "dismantled", "demantele": "dismantled", "demonte": "dismantled",
    "demoli": "dismantled", "retire": "dismantled",
}
FAIL_ALIASES = {
    "FO": "FO", "FC": "FC", "FL": "FL", "FAIL OPEN": "FO", "FAIL CLOSED": "FC",
    "FAIL LAST": "FL", "OUVERT": "FO", "FERME": "FC",
}


def infer_equipment_type(tag):
    cleaned = tag.strip().upper()
    if re.match(r"^I(T)?[-_ ]?\d", cleaned) or cleaned.startswith("I-"):
        return "interlock"
    prefix = re.split(r"[-_ 0-9]", cleaned, 1)[0]
    if prefix in VALVE_PREFIXES:
        return "valve"
    if prefix in INSTRUMENT_PREFIXES:
        return "instrument"
    return "equipment"


def parse_equipment_type(value, tag):
    text = cell_to_text(value)
    if text is None:
        return infer_equipment_type(tag)
    lowered = normalize_header(text)
    if lowered in TYPE_ALIASES:
        return TYPE_ALIASES[lowered]
    return infer_equipment_type(tag)


def parse_status(value, default):
    text = cell_to_text(value)
    if text is None:
        return default if default in TAG_STATUSES else "active"
    lowered = normalize_header(text)
    if lowered in STATUS_ALIASES:
        return STATUS_ALIASES[lowered]
    return default if default in TAG_STATUSES else "active"


def parse_alarm(value):
    if is_blank(value) or isinstance(value, bool):
        return None
    if isinstance(value, str) and value.strip().upper() == "HOLD":
        return "HOLD"
    return parse_number(value)


def parse_fail_action(value):
    text = cell_to_text(value)
    if text is None:
        return None
    upper = text.strip().upper()
    if upper in FAIL_ALIASES:
        return FAIL_ALIASES[upper]
    return None


def resolve_column_indices(headers, mapping):
    columns = mapping.get("columns")
    if not isinstance(columns, dict):
        fail("mapping.json is missing its columns object")
    norm_headers = [normalize_header(header) for header in headers]
    resolved = {}
    for key in COLUMN_KEYS:
        wanted = columns.get(key)
        if wanted is None or (isinstance(wanted, str) and not wanted.strip()):
            resolved[key] = None
            continue
        if not isinstance(wanted, str):
            fail(f"mapping columns['{key}'] must be a header name string or null")
        target = normalize_header(wanted)
        found = None
        for index, header in enumerate(norm_headers):
            if header == target:
                found = index
                break
        if found is None:
            fail(f"mapped header for '{key}' was not found in the sheet: {wanted!r}")
        resolved[key] = found
    return resolved


def cell_at(row, index):
    if index is None or index >= len(row):
        return None
    return row[index]


def assign_staged_positions(tags, refs_by_sheet):
    """Stage pins in wrapped columns safely inside [0.04, 0.96] per sheet."""
    for refs in refs_by_sheet.values():
        total = len(refs)
        if total == 0:
            continue
        cols = 12 if total <= 480 else 24
        rows = math.ceil(total / cols)
        for position, (tag_index, ref_index) in enumerate(refs):
            col = position % cols
            row = position // cols
            x = 0.04 + (col + 0.5) * (0.92 / cols)
            y = 0.04 + (row + 0.5) * (0.92 / rows)
            ref = tags[tag_index]["sheets"][ref_index]
            ref["x"] = round(min(0.96, max(0.04, x)), 4)
            ref["y"] = round(min(0.96, max(0.04, y)), 4)
def build_manifest(manifest_path, mapping, pngs, warnings):
    today = dt.date.today().isoformat()
    meta = mapping.get("manifest")
    if not isinstance(meta, dict):
        meta = {}
    default_type = str(meta.get("defaultSheetType") or "pid").strip().lower()
    if default_type not in SHEET_TYPES:
        fail("mapping manifest.defaultSheetType must be 'pid' or 'plot'")
    sheet_types = meta.get("sheetTypes") or {}
    if not isinstance(sheet_types, dict):
        fail("mapping manifest.sheetTypes must be an object")
    for value in sheet_types.values():
        if value not in SHEET_TYPES:
            fail("mapping manifest.sheetTypes values must be 'pid' or 'plot'")

    def type_for(stem):
        return sheet_types.get(stem, sheet_types.get(stem.upper(), default_type))

    if os.path.isfile(manifest_path):
        manifest = load_json_file(manifest_path, "existing manifest.json")
        if not isinstance(manifest, dict):
            fail("existing manifest.json is not a JSON object")
        existing = manifest.get("sheets") if isinstance(manifest.get("sheets"), list) else []
        by_id = {}
        by_file = {}
        for entry in existing:
            if not isinstance(entry, dict):
                continue
            if isinstance(entry.get("id"), str):
                by_id[entry["id"]] = entry
            if isinstance(entry.get("file"), str):
                by_file[os.path.basename(entry["file"])] = entry
        new_sheets = []
        seen_ids = set()
        for filename, width, height in pngs:
            stem = os.path.splitext(filename)[0]
            entry = by_id.get(stem) or by_file.get(filename)
            if entry is None:
                entry = {
                    "id": stem,
                    "title": stem,
                    "type": type_for(stem),
                    "file": "drawings/" + filename,
                    "width": width,
                    "height": height,
                }
            else:
                entry["file"] = "drawings/" + filename
                entry["width"] = width
                entry["height"] = height
                entry.setdefault("title", stem)
                entry.setdefault("type", type_for(stem))
            if entry.get("id") in seen_ids:
                continue
            seen_ids.add(entry.get("id"))
            new_sheets.append(entry)
        dropped = len(existing) - len(new_sheets)
        if dropped > 0:
            warnings.append(f"{dropped} manifest sheet entry(ies) dropped (no matching PNG in drawings dir)")
        manifest["sheets"] = new_sheets
        manifest["updatedAt"] = today
    else:
        units = meta.get("units") or {}
        if not isinstance(units, dict) or any(
            not isinstance(k, str) or not isinstance(v, str) for k, v in units.items()
        ):
            fail("mapping manifest.units must be an object of string values")
        coordinate_system = meta.get("coordinateSystem") or {}
        manifest = {
            "unitName": str(meta.get("unitName") or "Unit (edit unitName)"),
            "unitCode": str(meta.get("unitCode") or "UNIT-CODE"),
            "sourceRev": str(meta.get("sourceRev") or "Rev0"),
            "updatedAt": str(meta.get("updatedAt") or today),
            "coordinateSystem": {
                "pid2d": str(coordinate_system.get("pid2d") or DEFAULT_COORDINATE_SYSTEM["pid2d"]),
                "model3d": str(coordinate_system.get("model3d") or DEFAULT_COORDINATE_SYSTEM["model3d"]),
            },
            "units": units,
            "sheets": [],
            "model3d": None,
        }
        for filename, width, height in pngs:
            stem = os.path.splitext(filename)[0]
            manifest["sheets"].append(
                {
                    "id": stem,
                    "title": stem,
                    "type": type_for(stem),
                    "file": "drawings/" + filename,
                    "width": width,
                    "height": height,
                }
            )
    manifest["sheets"].sort(key=lambda entry: str(entry.get("id", "")))
    return manifest
def normalize_interlock(entry, index):
    if not isinstance(entry, dict):
        fail(f"interlocks[{index}] is not a JSON object")
    ident = entry.get("id")
    trigger = entry.get("trigger")
    voting = entry.get("voting")
    actions = entry.get("actions")
    source_sheet = entry.get("sourceSheet")
    if not isinstance(ident, str) or not ident.strip():
        fail(f"interlocks[{index}] needs a non-empty string id")
    if not isinstance(trigger, str):
        fail(f"interlocks[{index}] needs a string trigger")
    if not isinstance(voting, str):
        fail(f"interlocks[{index}] needs a string voting")
    if not isinstance(actions, list) or any(not isinstance(item, str) for item in actions):
        fail(f"interlocks[{index}] needs an actions[] array of strings")
    if not isinstance(source_sheet, str) or not source_sheet.strip():
        fail(f"interlocks[{index}] needs a non-empty sourceSheet string")
    return {
        "id": ident.strip(),
        "trigger": trigger,
        "voting": voting,
        "actions": list(actions),
        "sourceSheet": source_sheet.strip(),
    }


def build_interlocks(interlocks_path, tags, sheet_ids, stats):
    if interlocks_path:
        raw = load_json_file(interlocks_path, "interlocks file")
        if not isinstance(raw, list):
            fail("interlocks file must be a JSON array")
        entries = [normalize_interlock(entry, index) for index, entry in enumerate(raw)]
        known = {entry["id"] for entry in entries}
        missing = {ref for tag in tags for ref in tag["interlocks"] if ref not in known}
        if missing:
            stats["missing_interlock_refs"] = len(missing)
        return entries

    wanted = {}
    for tag in tags:
        primary = tag["sheets"][0]["sheetId"] if tag["sheets"] else None
        for ref in tag["interlocks"]:
            wanted.setdefault(ref, None)
            if wanted[ref] is None and primary in sheet_ids:
                wanted[ref] = primary
    entries = []
    for ident in sorted(wanted):
        source = wanted[ident] or (sheet_ids[0] if sheet_ids else None)
        if source is None:
            stats["unassigned_interlock_stubs"] = stats.get("unassigned_interlock_stubs", 0) + 1
            continue
        entries.append(
            {
                "id": ident,
                "trigger": "EDIT ME - interlock trigger",
                "voting": "EDIT ME",
                "actions": [],
                "sourceSheet": source,
            }
        )
    return entries


def build_legend(legend_path):
    if legend_path:
        raw = load_json_file(legend_path, "legend file")
        if not isinstance(raw, dict):
            fail("legend file must be a JSON object")
        legend = {}
        for key in ("fluids", "insulation", "isaPrefixes"):
            section = raw.get(key)
            if not isinstance(section, dict) or any(
                not isinstance(k, str) or not isinstance(v, str) for k, v in section.items()
            ):
                fail(f"legend.{key} must be an object of string values")
            legend[key] = {str(k): str(v) for k, v in section.items()}
        return legend
    return {"fluids": {}, "insulation": {}, "isaPrefixes": {}}


def write_json(path, payload):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, indent=2, ensure_ascii=False, allow_nan=False)
        fh.write("\n")


def run_validator(pack_dir):
    if not os.path.isfile(VALIDATOR):
        print("warning: 04-validate-pack.py not found — skipping validation", file=sys.stderr)
        return 0
    result = subprocess.run(
        [sys.executable, VALIDATOR, pack_dir, "--repo", REPO_ROOT],
        check=False,
    )
    return result.returncode
def cmd_convert(args):
    input_path = clean_path_arg(args.input)
    map_path = clean_path_arg(args.map_path)
    drawings_dir = clean_path_arg(args.drawings)
    out_dir = clean_path_arg(args.out)
    interlocks_path = clean_path_arg(args.interlocks) if args.interlocks else None
    legend_path = clean_path_arg(args.legend) if args.legend else None

    if not os.path.isfile(input_path):
        fail(f"spreadsheet not found: {input_path}")
    if not os.path.isfile(map_path):
        fail(f"mapping file not found: {map_path}")
    if not os.path.isdir(drawings_dir):
        fail(f"drawings dir not found: {drawings_dir}")

    mapping = load_json_file(map_path, "mapping file")
    if not isinstance(mapping, dict):
        fail("mapping file must be a JSON object")
    tables = load_tables(input_path)
    spreadsheet_cfg = mapping.get("spreadsheet") or {}
    if not isinstance(spreadsheet_cfg, dict):
        fail("mapping.spreadsheet must be an object")
    _, rows = pick_table(tables, spreadsheet_cfg.get("sheet"))
    header_row = spreadsheet_cfg.get("header_row")
    if header_row is None:
        header_row = find_header_row(rows) + 1
    if not isinstance(header_row, int) or header_row < 1 or header_row > len(rows):
        fail(f"mapping.spreadsheet.header_row is out of range: {header_row!r}")
    headers = header_texts(rows, header_row - 1)
    data_start = spreadsheet_cfg.get("data_start_row") or (header_row + 1)
    if not isinstance(data_start, int) or data_start < header_row + 1:
        fail(f"mapping.spreadsheet.data_start_row is invalid: {data_start!r}")

    resolved = resolve_column_indices(headers, mapping)
    if resolved["tag"] is None:
        fail("columns.tag must be mapped to a header in mapping.json")
    delimiters = str(mapping.get("listDelimiter") or ";")
    defaults = mapping.get("defaults") if isinstance(mapping.get("defaults"), dict) else {}
    default_status = str(defaults.get("status") or "active")
    if default_status not in TAG_STATUSES:
        default_status = "active"
    default_subtype = str(defaults.get("subtype") or "")
    default_verification = str(defaults.get("verificationStatus") or "source-unverified")
    if default_verification not in VERIFICATION_STATUSES:
        default_verification = "source-unverified"

    pngs = discover_drawings(drawings_dir)
    if not pngs:
        fail(f"no PNG files found in drawings dir: {drawings_dir}")

    warnings = []
    manifest = build_manifest(os.path.join(out_dir, "manifest.json"), mapping, pngs, warnings)
    sheet_ids = [str(entry.get("id")) for entry in manifest["sheets"]]
    sheet_lookup = {}
    for entry in manifest["sheets"]:
        sid = str(entry.get("id"))
        sheet_lookup[sid.lower()] = sid
        if isinstance(entry.get("file"), str):
            base = os.path.basename(entry["file"])
            sheet_lookup[base.lower()] = sid
            sheet_lookup[os.path.splitext(base)[0].lower()] = sid

    stats = {
        "rows": 0,
        "duplicate_rows": 0,
        "unknown_sheet_refs": 0,
        "unparsed_alarm_cells": 0,
        "unparsed_fail_actions": 0,
        "invalid_verification_values": 0,
    }
    tags = []
    seen_tags = {}
    refs_by_sheet = {}
    for row in rows[data_start - 1 :]:
        def get(key, _row=row):
            return cell_at(_row, resolved[key])

        tag_raw = cell_to_text(get("tag"))
        if tag_raw is None:
            continue
        stats["rows"] += 1
        tag_id = re.sub(r"\s+", " ", tag_raw).strip().upper()
        if tag_id in seen_tags:
            stats["duplicate_rows"] += 1
            continue

        refs = []
        for raw_sheet in split_list(get("sheets"), delimiters):
            key = raw_sheet.strip()
            if key.lower().endswith(".png"):
                key = key[:-4]
            sid = sheet_lookup.get(key.lower())
            if sid is None:
                stats["unknown_sheet_refs"] += 1
                continue
            if any(ref["sheetId"] == sid for ref in refs):
                continue
            refs.append({"sheetId": sid, "x": 0.0, "y": 0.0})

        range_value = parse_number(get("normalRange.value"))
        range_min = parse_number(get("normalRange.min"))
        range_max = parse_number(get("normalRange.max"))
        range_unit = cell_to_text(get("normalRange.unit"))
        if any(v is not None for v in (range_value, range_min, range_max, range_unit)):
            normal_range = {"value": range_value, "min": range_min, "max": range_max, "unit": range_unit}
        else:
            normal_range = None

        alarms = {}
        for slot in ("LL", "L", "H", "HH"):
            raw_alarm = get("alarms." + slot)
            value = parse_alarm(raw_alarm)
            if value is None and not is_blank(raw_alarm):
                stats["unparsed_alarm_cells"] += 1
            alarms[slot] = value

        fail_raw = get("failAction")
        fail_action = parse_fail_action(fail_raw)
        if fail_action is None and not is_blank(fail_raw):
            stats["unparsed_fail_actions"] += 1

        area = cell_to_text(get("location.area"))
        elevation = cell_to_text(get("location.elevation"))
        access = cell_to_text(get("location.access"))
        if any(v is not None for v in (area, elevation, access)):
            location = {
                "area": area or "",
                "elevation": elevation or "",
                "access": access or "",
                "meshName": None,
                "coords3d": None,
            }
        else:
            location = None

        iso_values = {
            key: cell_to_text(get("isolation." + key))
            for key in ("upstream", "downstream", "bypass", "drain", "vent")
        }
        isolation = iso_values if any(v is not None for v in iso_values.values()) else None

        verification_raw = get("verificationStatus")
        verification = cell_to_text(verification_raw)
        if verification is None:
            verification = default_verification
        elif verification not in VERIFICATION_STATUSES:
            stats["invalid_verification_values"] += 1
            verification = default_verification

        source_rev = cell_to_text(get("sourceRev"))
        if source_rev is None:
            source_rev = str((mapping.get("manifest") or {}).get("sourceRev") or "Rev0")

        record = {
            "tag": tag_id,
            "altTags": [item.upper() for item in split_list(get("altTags"), delimiters)],
            "description": cell_to_text(get("description")) or "",
            "equipmentType": parse_equipment_type(get("equipmentType"), tag_id),
            "subtype": cell_to_text(get("subtype")) or default_subtype,
            "status": parse_status(get("status"), default_status),
            "loop": cell_to_text(get("loop")),
            "keywords": split_list(get("keywords"), delimiters),
            "service": cell_to_text(get("service")),
            "lineNumber": cell_to_text(get("lineNumber")),
            "hazards": split_list(get("hazards"), delimiters),
            "normalRange": normal_range,
            "alarms": alarms,
            "interlocks": [item.upper() for item in split_list(get("interlocks"), delimiters)],
            "failAction": fail_action,
            "location": location,
            "sheets": refs,
            "offPageLinks": [],
            "isolation": isolation,
            "sourceRev": source_rev,
            "fieldNotes": cell_to_text(get("fieldNotes")),
            "verificationStatus": verification,
        }
        tag_index = len(tags)
        tags.append(record)
        seen_tags[tag_id] = tag_index
        for ref_index, ref in enumerate(refs):
            refs_by_sheet.setdefault(ref["sheetId"], []).append((tag_index, ref_index))
    assign_staged_positions(tags, refs_by_sheet)
    interlocks = build_interlocks(interlocks_path, tags, sheet_ids, stats)
    legend = build_legend(legend_path)

    pinned = sum(1 for tag in tags if tag["sheets"])
    unpinned = len(tags) - pinned
    print(f"Rows read: {stats['rows']} | tags: {len(tags)} (pinned: {pinned}, unpinned: {unpinned})")
    print(
        f"Sheets: {len(manifest['sheets'])} | interlocks: {len(interlocks)} | legend: "
        f"fluids={len(legend['fluids'])} insulation={len(legend['insulation'])} "
        f"isaPrefixes={len(legend['isaPrefixes'])}"
    )
    for note in warnings:
        print(f"warning: {note}", file=sys.stderr)
    for key in (
        "duplicate_rows",
        "unknown_sheet_refs",
        "unparsed_alarm_cells",
        "unparsed_fail_actions",
        "invalid_verification_values",
        "missing_interlock_refs",
        "unassigned_interlock_stubs",
    ):
        if stats.get(key):
            print(f"warning: {key}: {stats[key]}", file=sys.stderr)

    if args.dry_run:
        print("dry-run: nothing written (validation skipped).")
        return 0

    os.makedirs(out_dir, exist_ok=True)
    write_json(os.path.join(out_dir, "manifest.json"), manifest)
    write_json(os.path.join(out_dir, "tags.json"), tags)
    write_json(os.path.join(out_dir, "interlocks.json"), interlocks)
    write_json(os.path.join(out_dir, "legend.json"), legend)
    print(f"Wrote manifest.json, tags.json, interlocks.json, legend.json → {out_dir}")

    # Make sure every manifest-referenced PNG exists inside the pack's drawings/.
    out_drawings = os.path.join(out_dir, "drawings")
    copied = 0
    for filename, _width, _height in pngs:
        target = os.path.join(out_drawings, filename)
        if os.path.isfile(target):
            continue
        source = os.path.join(drawings_dir, filename)
        if os.path.isfile(source):
            os.makedirs(out_drawings, exist_ok=True)
            shutil.copy2(source, target)
            copied += 1
    if copied:
        print(f"Copied {copied} PNG(s) into {out_drawings} (missing from the pack dir).")

    if args.skip_validate:
        print("Validation skipped (--skip-validate).")
        return 0
    return run_validator(out_dir)


def main():
    parser = argparse.ArgumentParser(
        description="Convert a tag-register spreadsheet into the unit-data JSON pack.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Modes:\n"
            "  --inspect SPREADSHEET              sheet names, row counts, headers only\n"
            "  --init-map SPREADSHEET --out M     write an editable mapping.json\n"
            "  --input SPREADSHEET --map M --drawings DIR --out PACK_DIR\n"
            "                                     convert to manifest/tags/interlocks/legend JSON\n"
        ),
    )
    parser.add_argument("--inspect", metavar="SPREADSHEET")
    parser.add_argument("--init-map", dest="init_map", metavar="SPREADSHEET")
    parser.add_argument("--input", metavar="SPREADSHEET")
    parser.add_argument("--map", dest="map_path", metavar="MAPPING_JSON")
    parser.add_argument("--drawings", metavar="DIR")
    parser.add_argument("--out", metavar="PATH", help="mapping output or pack dir")
    parser.add_argument("--interlocks", metavar="JSON")
    parser.add_argument("--legend", metavar="JSON")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--skip-validate", action="store_true")
    args = parser.parse_args()

    modes = [bool(args.inspect), bool(args.init_map), bool(args.input)]
    if sum(modes) != 1:
        parser.error("choose exactly one of --inspect, --init-map or --input")

    if args.inspect:
        cmd_inspect(clean_path_arg(args.inspect))
        return 0
    if args.init_map:
        if not args.out:
            parser.error("--init-map requires --out <mapping.json>")
        cmd_init_map(clean_path_arg(args.init_map), clean_path_arg(args.out))
        return 0

    if not args.map_path:
        parser.error("--input requires --map <mapping.json>")
    if not args.drawings:
        parser.error("--input requires --drawings <dir>")
    if not args.out:
        parser.error("--input requires --out <pack_dir>")
    return cmd_convert(args)


if __name__ == "__main__":
    sys.exit(main())
