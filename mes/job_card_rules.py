"""Job card timeline rules ported from Flask routes/job_cards.py.

Only the pure route-shaping functions are ported. Rule numbers refer to the Job Card
business rules register; only JC-15 was supplied, other numbers are left as JC-?.
Behaviour is kept identical to Flask, including quirks (see the job card rules report).
"""
import math
import re

PROCESS_COUNT = 25
FIXED_PROCESS_FLOW = ["Drawing", "Raw Material", "Cutting"]  # defined in Flask, never used there
FINAL_PROCESS_PREFIX = ["Drawing", "Raw Material", "Cutting"]
FINAL_PROCESS_SUFFIX = ["Quality Check", "Store"]
KNOWN_PROCESS_NAMES = [
    "CNC Machining 1st Side", "CNC Machining 2nd Side", "Drilling & Tapping", "Heat Treatment",
    "Raw Material", "Rough Turning", "CNC Machining", "VMC Machining", "Sub Contract",
    "Normalising", "ID Grinding", "OD Grinding", "Blackening", "Inspection", "Broaching",
    "Assembly", "Grinding", "Slitting", "Drawing", "Cutting", "Turning", "Milling", "Forging",
    "Store", "VMC",
]

_BLANK_WORDS = ("", "none", "nan", "nat", "-")

# Flask lowercases before these replacements, so the two mojibake spellings can never
# match (they become "ã¸" / "ã˜"). Kept in the same order to stay identical.
_DIA_REPLACEMENTS = (("Ã¸", "dia"), ("Ã˜", "dia"), ("ø", "dia"), ("Ø", "dia"))

_IGNORED_KEYS = frozenset((
    "itemdesc", "itemdescription", "itemname", "witemdesc", "witemdescription", "witemname",
    "itemcode", "childcode", "jobcardno", "jobcard", "process", "processdescription",
    "processdescritption", "page", "pageno", "date", "size", "material", "materail", "drgno", "rev",
))
_IGNORED_FRAGMENTS = (
    "nmtg mechtrans", "company", "page no", "job card", "process description", "process descritption",
)

# Longest first; ties keep list order (Python's sort is stable, as in Flask).
_KNOWN_BY_LENGTH = sorted(KNOWN_PROCESS_NAMES, key=len, reverse=True)

_SEQUENCE_ALIASES = {
    "rm": "rawmaterial", "rawmat": "rawmaterial", "rawmaterial": "rawmaterial",
    "qualitycheck": "qc", "quality": "qc", "qc": "qc",
}


def normalize_text(value):
    """JC-?. Display text: NBSP to space, strip, blank words to "", collapse whitespace,
    "12.0" to "12"."""
    if value is None:
        return ""
    if isinstance(value, float) and math.isnan(value):
        return ""
    value = str(value).replace(" ", " ").strip()
    if value.lower() in _BLANK_WORDS:
        return ""
    value = re.sub(r"\s+", " ", value)
    if re.fullmatch(r"\d+\.0", value):
        return value[:-2]
    return value


def normalize_key(value):
    """JC-?. Comparison key: lowercase, slashed o to "dia", keep only a-z and 0-9."""
    value = normalize_text(value).lower()
    for old, new in _DIA_REPLACEMENTS:
        value = value.replace(old, new)
    return re.sub(r"[^a-z0-9]+", "", value)


def is_ignored_raw_value(value):
    """JC-?. Cells that are labels, numbers, dates, page markers or letterhead, not processes.
    (Flask _is_ignored_raw_value; needed by canonical_process_name.)"""
    value = normalize_text(value)
    key = normalize_key(value)
    if not value or value in (":", "::"):
        return True
    if key in _IGNORED_KEYS:
        return True
    if re.fullmatch(r"\d+(?:\.\d+)?", value):
        return True
    if re.fullmatch(r"\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}", value):
        return True
    if re.fullmatch(r"page\s*[-:]?\s*\d+", value.lower()):
        return True
    return any(fragment in value.lower() for fragment in _IGNORED_FRAGMENTS)


def canonical_process_name(value, allow_contains=True):
    """JC-?. Map a raw cell to a known process name, longest name first.
    With allow_contains, a known key anywhere inside the value's key also matches."""
    value = normalize_text(value)
    if is_ignored_raw_value(value):
        return ""
    value_key = normalize_key(value)
    if not value_key:
        return ""
    for process in _KNOWN_BY_LENGTH:
        process_key = normalize_key(process)
        if value_key == process_key or (allow_contains and process_key in value_key):
            return process
    return ""


def dedupe_processes(processes):
    """JC-?. Normalised names, first occurrence kept by normalize_key, blank keys dropped."""
    result, seen = [], set()
    for process in processes:
        process = normalize_text(process)
        key = normalize_key(process)
        if not key or key in seen:
            continue
        seen.add(key)
        result.append(process)
    return result


def sequence_process_key(process):
    """JC-?. normalize_key plus aliases: rm/rawmat to rawmaterial, quality/qualitycheck to qc."""
    key = normalize_key(process)
    return _SEQUENCE_ALIASES.get(key, key)


def build_final_process_sequence(processes):
    """JC-15. Default job card timeline: Drawing, Raw Material, Cutting + steps
    + Quality Check, Store. Steps matching a prefix/suffix stage or an earlier step
    (by sequence_process_key) are dropped; at most 20 steps, 25 stages in total."""
    prefix = list(FINAL_PROCESS_PREFIX)
    suffix = list(FINAL_PROCESS_SUFFIX)
    prefix_keys = {sequence_process_key(p) for p in prefix}
    suffix_keys = {sequence_process_key(p) for p in suffix}
    seen = set(prefix_keys)
    middle = []
    max_middle = max(0, PROCESS_COUNT - len(prefix) - len(suffix))
    for process in processes or []:
        name = normalize_text(process)
        key = sequence_process_key(name)
        if not name or not key:
            continue
        if key in prefix_keys or key in suffix_keys or key in seen:
            continue
        middle.append(name)
        seen.add(key)
        if len(middle) >= max_middle:
            break
    return (prefix + middle + suffix)[:PROCESS_COUNT]


# ---------------------------------------------------------------------------
# JC-27: PDF upload timeline. Port of Flask job_cards.py lines 7113-7145 plus the
# use_as_is / preserve_occurrences path of insert_missing_process_day_rows (895-1242),
# for a new job card (no existing stage rows).
# ---------------------------------------------------------------------------

PDF_PROCESS_NAME_EXCEPTIONS = (
    "CNC Machining", "CNC Machining 2st Side", "CNC Machining 3rd Side", "Finish Operation",
    "Drawing", "Raw Material", "Quality Check", "Store", "VMC Machining", "Coller Cutting",
)

# "r/wqty" can never match: normalize_key strips "/". Kept to mirror Flask.
BAD_STAGE_KEYS = frozenset((
    "mcno", "mchno", "machineno", "shift", "operator", "date", "checkedby", "issueqty", "okqty",
    "okayqty", "rejqty", "rwqty", "r/wqty", "hrs", "remark", "remarks", "sign", "signature", "no",
    "process", "processdescription", "processdescritption", "subcontractor", "chnno", "specialtool",
    "inspectionstatus", "0", "000",
))
_BAD_STAGE_FRAGMENTS = (
    "m/c. no", "machine no", "o.k. qty", "ok qty", "rej qty", "r/w qty",
    "process description", "process descritption", "inspection status",
)


def is_bad_stage_name(value):
    """JC-27. Junk stage names from the PDF grid: column labels, numbers, M/c. No. etc."""
    value = normalize_text(value)
    key = normalize_key(value)
    if not value:
        return True
    if key in BAD_STAGE_KEYS:
        return True
    if value in (":", "::", "-", "_"):
        return True
    if re.fullmatch(r"\d+(?:\.\d+)?", value):
        return True
    return any(fragment in value.lower() for fragment in _BAD_STAGE_FRAGMENTS)


def pdf_reference_names(process_master_names=(), process_names=()):
    """JC-27. Approved vocabulary for cleaning PDF labels (Flask _load_pdf_process_reference_names,
    without the database reads). process_master_names: process_master p1..p25 values, row by row;
    process_names: processes.process_name. First spelling per key wins, exceptions override,
    sorted by key length then text length, longest first."""
    names_by_key = {}
    for value in list(process_master_names) + list(process_names):
        value = normalize_text(value)
        key = normalize_key(value)
        if value and key and key not in names_by_key:
            names_by_key[key] = value
    for value in PDF_PROCESS_NAME_EXCEPTIONS:
        key = normalize_key(value)
        if key:
            names_by_key[key] = value
    return sorted(names_by_key.values(),
        key=lambda v: (len(normalize_key(v)), len(normalize_text(v))), reverse=True)


def canonicalize_pdf_process_candidate(value, reference_names):
    """JC-27. Exact approved name by key, else the first approved name the value starts with
    (case-insensitive) when followed by end, space, digit or one of - : / = ( [.
    Unknown names are returned unchanged (normalised)."""
    value = normalize_text(value)
    if not value:
        return ""
    value_key = normalize_key(value)
    for process in reference_names or []:
        process = normalize_text(process)
        if process and value_key == normalize_key(process):
            return process
    value_fold = value.casefold()
    for process in reference_names or []:
        process = normalize_text(process)
        if not process:
            continue
        if not value_fold.startswith(process.casefold()):
            continue
        remainder = value[len(process):]  # length of process, applied to value, as in Flask
        if not remainder:
            return process
        first = remainder[0]
        if first.isspace() or first.isdigit() or first in "-:/=([":
            return process
    return value


def is_child_c_item(item_name):
    """JC-27. -C rule for the PDF path: first active item name, uppercased, whitespace
    removed, ends in "-C". (Differs from route_rules.child_c_policy, which checks all items.)"""
    return re.sub(r"\s+", "", str(item_name or "").upper()).endswith("-C")


def build_pdf_timeline(pdf_processes, child_c=False, *, reference_names):
    """JC-27. Job card stages for a PDF upload (new job card):
    Drawing, Raw Material + canonicalised PDF processes in order + Quality Check, Store.
    Repeats kept; Cutting only if the PDF lists it; Drawing/Raw Material in the PDF are
    dropped (forced to the front); junk stage names and every Assembly removed; for a
    -C item every Store is removed. Quality Check/Store already in the PDF are kept too,
    so they can appear twice. reference_names: see pdf_reference_names()."""
    route = []
    for process in pdf_processes:
        name = canonicalize_pdf_process_candidate(process, reference_names)
        if name:
            route.append(name)
    route.extend(["Quality Check", "Store"])

    cleaned = []
    for process in route:
        process = normalize_text(process)
        if is_bad_stage_name(process):
            continue
        cleaned.append(canonical_process_name(process, allow_contains=False) or process)

    start_keys = {sequence_process_key("Drawing"), sequence_process_key("Raw Material")}
    final = ["Drawing", "Raw Material"] + [p for p in cleaned if sequence_process_key(p) not in start_keys]
    if not final:  # unreachable (Drawing is always present); mirrors Flask
        final = build_final_process_sequence([])
    final = [p for p in final if not is_bad_stage_name(p)]
    assembly = sequence_process_key("Assembly")
    final = [p for p in final if sequence_process_key(p) != assembly]
    if child_c:
        drop = {assembly, sequence_process_key("Store")}
        final = [p for p in final if sequence_process_key(p) not in drop]

    stages = []  # rows Flask inserts: normalised names with a non-empty key
    for process in final:
        process = normalize_text(process)
        if process and sequence_process_key(process):
            stages.append(process)
    return stages
