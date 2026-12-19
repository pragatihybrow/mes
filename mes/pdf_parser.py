"""PDF job card parser, ported from the Flask server.

This is routes/job_cards.py's parse_pdf_job_card_format and every helper it
needs, pulled out by line range and left byte-identical. The parser touches no
database and no web framework, so exactly one line differs from the original:
the import of incoming_process_name now comes from mes.route_rules instead of
services.process_route_service.

Verified against the Flask original with mes/pdf_parser_compare.py.

Note on rules:
  JC-28 (Quality Check appears exactly once) and JC-29 (table headings are not
  processes) are NOT applied here. They belong to the timeline builder in
  job_card_rules.py, not to parsing. _canonical_process_name's allow_contains
  behaviour is left as the server has it.
"""

import json
import logging
import re
from datetime import date, datetime
from io import BytesIO
import io
import math
import pandas as pd

logger = logging.getLogger(__name__)


def label_pattern(alias):
    tokens = re.findall(r"[A-Za-z0-9]+", alias)
    if not tokens:
        return ""
    return r"\s*".join(re.escape(token) + r"\.?" for token in tokens)


def is_number_value(value):
    value = clean(value)
    return bool(re.fullmatch(r"\d+(?:\.\d+)?", value))


def is_date_value(value):
    value = clean(value)
    if not value:
        return False
    if re.fullmatch(r"\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}", value):
        return True
    if re.fullmatch(r"\d{1,2}-[A-Za-z]{3,9}-\d{2,4}", value):
        return True
    return False


def is_code(value):
    value = clean(value)
    return bool(re.fullmatch(r"[A-Z]{2,}[A-Z0-9/-]*\d[A-Z0-9/-]*", value, flags=re.IGNORECASE))


def is_bad_final_value(value):
    value = clean(value)
    if not value:
        return True
    if looks_like_label(value):
        return True

    bad_keys = {
        "wono",
        "workorderno",
        "itemname",
        "witemname",
        "itemdesc",
        "witemdesc",
        "itemdescription",
        "witemdescription",
        "material",
        "materail",
        "size",
        "process",
        "processdescription",
        "processdescritption",
        "jobcardno",
        "jobcard",
        "bomno",
        "drgno",
        "drawingno",
        "rev",
    }
    return normalize_key(value) in bad_keys


WO_NO_RE = re.compile(r"\bW(?:O)?\d{5,}\b", re.IGNORECASE)


SO_NO_RE = re.compile(r"\bS\d{3,}\b", re.IGNORECASE)


KNOWN_PROCESS_NAMES = [
    "CNC Machining 1st Side",
    "CNC Machining 2nd Side",
    "Drilling & Tapping",
    "Heat Treatment",
    "Raw Material",
    "Rough Turning",
    "CNC Machining",
    "VMC Machining",
    "Sub Contract",
    "Normalising",
    "ID Grinding",
    "OD Grinding",
    "Blackening",
    "Inspection",
    "Broaching",
    "Assembly",
    "Grinding",
    "Slitting",
    "Drawing",
    "Cutting",
    "Turning",
    "Milling",
    "Forging",
    "Store",
    "VMC",
]


def normalize_text(value):
    if value is None:
        return ""
    if isinstance(value, float) and math.isnan(value):
        return ""
    value = str(value).replace("\u00a0", " ").strip()
    if value.lower() in ("", "none", "nan", "nat", "-"):
        return ""
    value = re.sub(r"\s+", " ", value)
    if re.fullmatch(r"\d+\.0", value):
        return value[:-2]
    return value


def normalize_header(value):
    value = clean(value).lower().replace("\u00a0", " ")
    value = re.sub(r"[_\s]+", " ", value)
    value = re.sub(r"\s*:\s*", ": ", value)
    return value.strip().rstrip(":")


def is_wo_no_value(value):
    return bool(WO_NO_RE.fullmatch(clean(value)))


def is_so_no_value(value):
    return bool(SO_NO_RE.fullmatch(clean(value)))


def is_size_only_text(value):
    value = clean(value)
    if not value:
        return False
    return bool(re.fullmatch(
        r"(?:size\s*:?\s*)?(?:M\d+(?:\.\d+)?|[A-Za-z]?\s*[xX]\s*)?\d+(?:[./]\d+)?\s*[xX]\s*\d+(?:\.\d+)?(?:\s*[xX]\s*\d+(?:\.\d+)?)?",
        value,
        flags=re.IGNORECASE,
    ))


def is_size_like(value):
    value = clean(value)
    if not value:
        return False
    size_patterns = (
        r"\bM\d+(?:\.\d+)?\s*[xX]\s*\d+(?:\.\d+)?\b",
        r"\b(?:[A-Za-z]\s*[xX]\s*)?\d+(?:[./]\d+)?\s*[xX]\s*\d+(?:\.\d+)?(?:\s*[xX]\s*\d+(?:\.\d+)?)?\b",
    )
    return any(re.search(pattern, value, flags=re.IGNORECASE) for pattern in size_patterns)


def is_good_item_desc(value):
    value = clean(value)
    if is_bad_final_value(value):
        return False
    if is_code(value):
        return False
    if is_number_value(value):
        return False
    if is_date_value(value):
        return False

    value_lower = value.lower()
    bad_fragments = (
        "nmtg mechtrans",
        "job card",
        "against work order",
        "work order sub assembly",
        "process description",
        "process descritption",
        "page -",
        "page no",
    )
    if any(fragment in value_lower for fragment in bad_fragments):
        return False

    return True


def is_child_code_candidate(value):
    value = clean(value)
    if not is_code(value):
        return False
    if is_so_no_value(value) or is_wo_no_value(value):
        return False
    if looks_like_label(value) or is_number_value(value):
        return False
    return True


def inline_value_for_alias(value, aliases):
    value = clean(value)
    if not value:
        return ""

    for alias in sorted(aliases, key=len, reverse=True):
        alias_key = normalize_key(alias)
        if ":" in value:
            left, right = value.split(":", 1)
            if normalize_key(left) == alias_key:
                return clean(right)

        pattern = label_pattern(alias)
        if not pattern:
            continue
        stripped = re.sub(
            rf"^\s*{pattern}\s*[:\-]?\s*",
            "",
            value,
            count=1,
            flags=re.IGNORECASE,
        )
        if stripped != value and clean(stripped) and not looks_like_label(stripped):
            return clean(stripped)

    return ""


header_aliases = {
    "job_card_no": ["job card", "job_card", "job_card_no", "jc no", "job card no", "job card no."],
    "so_no": [
        "so no", "so no.", "s.o no", "s.o no.", "s.o. no", "s.o. no.",
        "so_no", "sale order no", "sales order no",
        "sales order", "sale order", "order no", "order number",
    ],
    "customer_name": ["customer name", "customer", "party name"],
    "parent_code": ["parent code", "parent_code", "fg code", "finished goods code", "parent item code"],
    "work_order_no": ["wo no", "wo no.", "work order no", "work_order_no", "work order number"],
    "so_date": ["so date", "so_date"],
    "job_card_date": ["job date", "job_card_date", "jc date", "job card date"],
    "child_code": ["child code", "child_code", "item code", "item_code"],
    "item_name": ["model", "item name", "item_name", "erpnext name", "item desc", "item description"],
    "size": ["size"],
    "material": ["material", "materail"],
    "so_qty": ["so qty", "so_qty", "qty", "quantity", "job quantity", "job qty"],
    "stock": ["stock"],
    "plan_qty": ["plan qty.", "plan qty", "plan_qty", "job card qty"],
    "part": ["part"],
    "dia": ["dia.", "dia"],
    "length": ["length"],
    "wip_status": ["wip status", "wip_status", "status"],
    "total_days": ["total days", "total_days"],
    "delivery_date": ["delivery date", "customer delivery date", "delivery_date"],
}


def common_preview_row(values, existing):
    job_card_no = clean(values.get("job_card_no"))
    so_qty = clean(values.get("so_qty"))
    plan_qty = clean(values.get("plan_qty")) or so_qty
    return {
        "job_card_no": job_card_no,
        "so_no": clean(values.get("so_no")),
        "customer_name": clean(values.get("customer_name")),
        "parent_code": clean(values.get("parent_code")),
        "work_order_no": clean(values.get("work_order_no")),
        "so_date": clean_date(values.get("so_date")),
        "job_card_date": clean_date(values.get("job_card_date")),
        "child_code": clean(values.get("child_code")),
        "assembly_name": clean(values.get("assembly_name")),
        "item_name": clean(values.get("item_name")),
        "size": clean(values.get("size")),
        "material": clean(values.get("material")),
        "so_qty": so_qty,
        "stock": clean(values.get("stock")),
        "plan_qty": plan_qty,
        "part": clean(values.get("part")),
        "dia": clean(values.get("dia")),
        "length": clean(values.get("length")),
        "wip_status": clean(values.get("wip_status")) or "Pending",
        "total_days": clean(values.get("total_days")) or "0",
        "delivery_date": clean_date(values.get("delivery_date")),
        "is_duplicate": job_card_no in existing,
    }


def _is_ignored_raw_value(value):
    value = normalize_text(value)
    value_lower = value.lower()
    key = normalize_key(value)
    if not value or value in (":", "::"):
        return True
    if key in {
        "itemdesc",
        "itemdescription",
        "itemname",
        "witemdesc",
        "witemdescription",
        "witemname",
        "itemcode",
        "childcode",
        "jobcardno",
        "jobcard",
        "process",
        "processdescription",
        "processdescritption",
        "page",
        "pageno",
        "date",
        "size",
        "material",
        "materail",
        "drgno",
        "rev",
    }:
        return True
    if re.fullmatch(r"\d+(?:\.\d+)?", value):
        return True
    if re.fullmatch(r"\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}", value):
        return True
    if re.fullmatch(r"page\s*[-:]?\s*\d+", value_lower):
        return True
    ignored_fragments = (
        "nmtg mechtrans",
        "company",
        "page no",
        "job card",
        "process description",
        "process descritption",
    )
    return any(fragment in value.lower() for fragment in ignored_fragments)


def _canonical_process_name(value, allow_contains=True):
    value = normalize_text(value)
    if _is_ignored_raw_value(value):
        return ""
    value_key = normalize_key(value)
    if not value_key:
        return ""

    for process in sorted(KNOWN_PROCESS_NAMES, key=len, reverse=True):
        process_key = normalize_key(process)
        if value_key == process_key or (allow_contains and process_key in value_key):
            return process
    return ""


DYNAMIC_LABEL_ALIASES = {
    "job_card_no": ["job card no", "job card no.", "job card"],
    "so_no": [
        "so no", "so no.", "s.o no", "s.o no.", "s.o. no", "s.o. no.",
        "sales order no", "sale order no",
    ],
    "work_order_no": ["wo no", "wo no.", "work order no", "work order number"],
    "job_card_date": ["job date", "job card date", "date"],
    "child_code": ["child code", "item code", "item_code", "witem code", "w item code"],
    "item_name": [
        "witem desc", "witem description", "witem name",
        "w item desc", "w item description", "w item name",
        "item desc", "item description", "item name", "model",
    ],
    "size": ["size", "size:"],
    "material": ["material", "materail"],
    "qty": ["job quantity", "job qty", "qty", "quantity", "plan qty", "job card qty"],
    "process": ["process description", "process descritption", "process"],
}


def normalize_key(value):
    value = normalize_text(value).lower()
    value = (
        value.replace("Ã¸", "dia")
        .replace("Ã˜", "dia")
        .replace("ø", "dia")
        .replace("Ø", "dia")
    )
    return re.sub(r"[^a-z0-9]+", "", value)


def extract_part_name_from_item_desc(item_desc):
    item_desc = normalize_text(item_desc)
    if not item_desc:
        return ""
    part = re.split(r"\s+of\s+", item_desc, maxsplit=1, flags=re.IGNORECASE)[0]
    part = re.split(r"\s+-\s+", part, maxsplit=1)[0]
    return normalize_text(part)


def extract_pdf_process_tables(raw_bytes):
    """Read numbered manufacturing cells, retaining repeated operations."""
    from io import BytesIO
    import pdfplumber
    from mes.route_rules import incoming_process_name

    routes = {}
    current_jc = None

    with pdfplumber.open(BytesIO(raw_bytes)) as pdf:
        for page in pdf.pages:
            text = page.extract_text() or ""

            ids = set(re.findall(
                r"Job\s*Card\s*No\.?\s*:?\s*(\d{4,12})",
                text, re.I
            ))

            if len(ids) > 1:
                raise ValueError(
                    "Multiple JC headers on one PDF page; "
                    "cannot assign process rows safely"
                )

            if ids:
                current_jc = next(iter(ids))

            found = False

            for table in page.extract_tables():
                headers = [
                    i for i, row in enumerate(table)
                    if len(row) >= 2
                    and normalize_key(row[0]) in ("no", "srno")
                    and normalize_key(row[1]) in (
                        "processdescription",
                        "processdescritption"
                    )
                ]

                if not headers:
                    continue

                if not current_jc or len(headers) != 1 or found:
                    raise ValueError(
                        "Ambiguous manufacturing table on PDF page %s"
                        % page.page_number
                    )

                found = True
                route = routes.setdefault(current_jc, [])
                count = len(route)

                for row in table[headers[0] + 1:]:
                    if len(row) < 2:
                        raise ValueError(
                            "Malformed manufacturing row for JC "
                            + current_jc
                        )

                    number = normalize_text(row[0])
                    label = normalize_text(row[1])

                    if not number and not label:
                        continue

                    expected = len(route) + 1

                    if (
                        number != str(expected)
                        or not label
                        or _is_ignored_raw_value(label)
                    ):
                        raise ValueError(
                            "JC %s: unreadable or missing "
                            "manufacturing row %d (PDF page %s)"
                            % (current_jc, expected, page.page_number)
                        )

                    name = (
                        _canonical_process_name(
                            label, allow_contains=False
                        )
                        or incoming_process_name(label)
                    )

                    route.append(name)

                if len(route) == count:
                    raise ValueError(
                        "Empty manufacturing table for JC "
                        + current_jc
                    )

            if not found and re.search(
                r"-+\s*Processes\s*-+", text, re.I
            ):
                raise ValueError(
                    "Manufacturing table not readable on PDF page %s"
                    % page.page_number
                )

    return routes


def clean(value):
    if value is None:
        return ""
    if isinstance(value, float) and math.isnan(value):
        return ""
    try:
        if pd.isna(value):
            return ""
    except Exception:
        pass

    value = str(value).replace("\u00a0", " ").strip()
    value = re.sub(r"\s+", " ", value)

    if value.lower() in ("", "none", "nan", "nat", "-"):
        return ""
    if re.fullmatch(r"\d+\.0", value):
        return value[:-2]
    return value


def clean_date(value):
    if hasattr(value, "strftime"):
        return value.strftime("%Y-%m-%d")

    value = clean(value)
    if not value:
        return ""

    for fmt in (
        "%d/%m/%Y %H:%M:%S",
        "%d/%m/%Y %H:%M",
        "%d/%m/%Y",
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%d",
        "%d-%m-%Y",
        "%d.%m.%Y",
        "%d-%b-%Y",
        "%d-%B-%Y",
    ):
        try:
            return datetime.strptime(value, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue

    try:
        parsed = pd.to_datetime(value, dayfirst=True, errors="coerce")
        if not pd.isna(parsed):
            return parsed.strftime("%Y-%m-%d")
    except Exception:
        pass

    return ""


def looks_like_label(value):
    normalized = normalize_header(value)
    if not normalized:
        return False

    all_aliases = set()
    for aliases in header_aliases.values():
        all_aliases.update(normalize_header(alias) for alias in aliases)

    extra_labels = {
        "job date",
        "wo no",
        "work order no",
        "bom no",
        "created by",
        "drg no",
        "drawing no",
        "rev",
        "rev.",
        "process descritption",
        "process description",
        "process",
        "item name",
        "witem name",
        "item desc",
        "witem desc",
        "item description",
        "witem description",
        "item code",
        "witem code",
        "material",
        "materail",
        "size",
        "qty",
        "quantity",
        "job quantity",
        "job qty",
        "page",
        "page no",
        "assembly",
        "assembly name",
    }

    return normalized in all_aliases or normalized in extra_labels or normalized.endswith(" no.")


def is_good_dynamic_item_name(value):
    value = clean(value)
    key = normalize_key(value)
    if key.startswith((
        "material",
        "materail",
        "size",
        "qty",
        "quantity",
        "jobquantity",
        "jobqty",
        "process",
        "wono",
        "workorderno",
        "sono",
    )):
        return False
    if not is_good_item_desc(value):
        return False
    if is_child_code_candidate(value) or is_so_no_value(value) or is_wo_no_value(value):
        return False
    if is_size_only_text(value):
        return False
    return True


def clean_size_value(value):
    value = clean(value)
    if not value:
        return ""

    inline = inline_value_for_alias(value, DYNAMIC_LABEL_ALIASES["size"])
    if inline:
        value = inline

    value = re.split(
        r"\b(?:material|materail|forging|forging weight|hrc|hardness|weight|qty|quantity|process|job card)\b",
        value,
        maxsplit=1,
        flags=re.IGNORECASE,
    )[0]
    value = clean(value.rstrip(":-,;"))

    patterns = (
        r"(M\d+(?:\.\d+)?\s*[xX]\s*\d+(?:\.\d+)?)",
        r"((?:[A-Za-z]\s*[xX]\s*)?\d+(?:[./]\d+)?\s*[xX]\s*\d+(?:\.\d+)?(?:\s*[xX]\s*\d+(?:\.\d+)?)?)",
    )
    for pattern in patterns:
        match = re.search(pattern, value, flags=re.IGNORECASE)
        if match:
            return clean(match.group(1))[:100]

    return value[:100] if is_size_like(value) else ""


def clean_qty_value(value):
    value = clean(value)
    if not value:
        return ""
    match = re.search(r"\b\d+(?:\.\d+)?\b", value)
    if not match:
        return ""
    return clean(match.group(0))


def extract_pdf_job_card_text(raw_bytes):
    """
    Extract text from a text-based NMTG ERP Job Card PDF.
    No OCR is used.
    """
    try:
        from pypdf import PdfReader
    except ImportError as exc:
        raise ValueError(
            "PDF support requires pypdf."
        ) from exc

    try:
        reader = PdfReader(io.BytesIO(raw_bytes))
    except Exception as exc:
        raise ValueError(
            f"Could not read PDF file: {exc}"
        ) from exc

    page_texts = []

    for page in reader.pages:
        try:
            # Layout mode keeps the ERP print columns/lines much
            # closer to their visual positions.
            page_text = page.extract_text(
                extraction_mode="layout"
            ) or ""
        except TypeError:
            page_text = page.extract_text() or ""

        if page_text.strip():
            page_texts.append(page_text)

    pdf_text = "\n".join(page_texts).strip()

    if not pdf_text:
        raise ValueError(
            "PDF contains no readable text. "
            "Scanned/image-only PDFs are not supported yet."
        )

    return pdf_text


def parse_pdf_job_card_format(raw_bytes, existing):
    """
    Parse NMTG ERP Job Card PDFs.

    Extracts:
    - Job Card No.
    - Job Date
    - Job Quantity
    - SO No.
    - WO No.
    - ERP Created By
    - WItem / Assembly description
    - BOM No. and BOM description
    - Child / Item Code
    - Item description
    - Size
    - Drawing No. and revision
    - Raw material code, description, UOM and quantity
    - Cutting size
    - ERP process sequence

    Extra PDF-only fields are returned in preview metadata.
    They are NOT written to database by this parser.
    """

    raw_text = extract_pdf_job_card_text(raw_bytes)

    if not re.search(
        r"\bJob\s+Card\b",
        raw_text,
        flags=re.IGNORECASE,
    ):
        return []

    jc_pattern = re.compile(
        r"Job\s*Card\s*No\.?\s*:\s*(\d{4,12})",
        flags=re.IGNORECASE,
    )

    matches = list(jc_pattern.finditer(raw_text))

    if not matches:
        return []

    routes_by_jc = extract_pdf_process_tables(raw_bytes)

    if set(routes_by_jc) != {m.group(1) for m in matches}:
        raise ValueError(
            "PDF manufacturing table missing or JC header mismatch"
        )

    def first_match(pattern, text):
        match = re.search(
            pattern,
            text,
            flags=re.IGNORECASE | re.MULTILINE,
        )
        return clean(match.group(1)) if match else ""

    def clean_line(value):
        value = clean(value)
        return re.sub(r"\s{2,}", " ", value).strip()

    preview = []
    seen_jcs = set()

    for idx, jc_match in enumerate(matches):
        job_card_no = clean(jc_match.group(1))

        if not job_card_no or job_card_no in seen_jcs:
            continue

        seen_jcs.add(job_card_no)

        seg_start = jc_match.start()
        seg_end = (
            matches[idx + 1].start()
            if idx + 1 < len(matches)
            else len(raw_text)
        )

        segment = raw_text[seg_start:seg_end]

        # Header fields
        job_date_raw = first_match(
            r"Job\s*Date\s*:\s*"
            r"(\d{1,2}/\d{1,2}/\d{4})",
            segment,
        )
        job_date = clean_date(job_date_raw)

        qty_raw = first_match(
            r"Job\s*Quantity\s*:\s*"
            r"(\d+(?:\.\d+)?)",
            segment,
        )
        qty = clean_qty_value(qty_raw)

        so_no = first_match(
            r"SO\s*No\.?\s*:\s*"
            r"(S\d{3,})",
            segment,
        ).upper()

        work_order_no = first_match(
            r"WO\s*No\.?\s*:\s*"
            r"(W(?:O)?\d{5,})",
            segment,
        ).upper()

        created_by = clean_line(
            first_match(
                r"Created\s*By\s*:\s*([^\r\n]+)",
                segment,
            )
        )

        assembly_name = clean_line(
            first_match(
                r"WItem\s*Desc\s*:\s*([^\r\n]+)",
                segment,
            )
        )

        bom_no = first_match(
            r"BOM\s*No\.?\s*:\s*"
            r"([A-Z0-9/-]+)",
            segment,
        )

        bom_description = clean_line(
            first_match(
                r"BOM\s*No\.?\s*:\s*"
                r"[A-Z0-9/-]+\s+([^\r\n]+)",
                segment,
            )
        )

        # Child code
        child_code = first_match(
            r"Item\s*Name\s*:\s*"
            r"([A-Z]{2,}[A-Z0-9/-]*\d[A-Z0-9/-]*)",
            segment,
        )

        # Item description is normally the next line after Item Name/code.
        item_name = ""

        item_match = re.search(
            r"Item\s*Name\s*:\s*"
            r"[A-Z]{2,}[A-Z0-9/-]*\d[A-Z0-9/-]*"
            r"[^\r\n]*[\r\n]+"
            r"\s*([^\r\n]+)",
            segment,
            flags=re.IGNORECASE,
        )

        if item_match:
            candidate = clean_line(item_match.group(1))

            if is_good_dynamic_item_name(candidate):
                item_name = candidate

        # Fallback: find a descriptive line immediately after child code.
        if not item_name and child_code:
            child_pos = segment.find(child_code)

            if child_pos >= 0:
                after_child = segment[
                    child_pos + len(child_code):
                ]

                for line in after_child.splitlines():
                    candidate = clean_line(line)

                    if not candidate:
                        continue

                    if normalize_key(candidate).startswith("size"):
                        break

                    if is_good_dynamic_item_name(candidate):
                        item_name = candidate
                        break

        size = first_match(
            r"\bSIZE\s*:\s*([^\r\n]+)",
            segment,
        )
        size = clean_size_value(size)

        drawing_no = first_match(
            r"Drg\s*No\.?\s*:\s*"
            r"([^,\r\n]+)",
            segment,
        )

        drawing_rev = first_match(
            r"\bRev\.?\s*:\s*"
            r"([A-Za-z0-9.-]+)",
            segment,
        )

        # Raw material block
        raw_material_code = ""
        raw_material_uom = ""
        raw_material_qty = ""
        raw_material_desc = ""
        cutting_size = ""
        rm_block = ""

        rm_match = re.search(
            r"Raw\s*Material\s*\.*"
            r"(.*?)"
            r"(?:-+\s*Processes\s*-+|\Z)",
            segment,
            flags=re.IGNORECASE | re.DOTALL,
        )

        if rm_match:
            rm_block = rm_match.group(1)

            rm_lines = [
                clean_line(line)
                for line in rm_block.splitlines()
                if clean_line(line)
            ]

            for line_idx, line in enumerate(rm_lines):
                material_row = re.match(
                    r"^"
                    r"([A-Z]{2,}[A-Z0-9/-]*\d[A-Z0-9/-]*)"
                    r"\s+"
                    r"([A-Za-z][A-Za-z0-9./-]*)"
                    r"\s+"
                    r"(\d+(?:\.\d+)?)"
                    r"$",
                    line,
                    flags=re.IGNORECASE,
                )

                if not material_row:
                    continue

                raw_material_code = clean(
                    material_row.group(1)
                )
                raw_material_uom = clean(
                    material_row.group(2)
                )
                raw_material_qty = clean(
                    material_row.group(3)
                )

                for desc_line in rm_lines[
                    line_idx + 1:
                    line_idx + 5
                ]:
                    if re.search(
                        r"CUTTING\s*SIZE",
                        desc_line,
                        flags=re.IGNORECASE,
                    ):
                        continue

                    if (
                        desc_line
                        and not looks_like_label(desc_line)
                    ):
                        raw_material_desc = desc_line
                        break

                break

            cutting_size = first_match(
                r"CUTTING\s*SIZE\s*[-:]\s*"
                r"([^\r\n]+)",
                rm_block,
            )

        # Detect a Child-C component in PDF Item Details.
        # Examples:
        #   Outer Ring ... - C
        #   Outer Ring ... -C
        item_details_has_child_c = bool(
            re.search(
                r"-\s*C(?:\s|$|[,;])",
                rm_block,
                flags=re.IGNORECASE,
            )
        )

        # ERP manufacturing processes from numbered PDF cells.
        processes = routes_by_jc[job_card_no]


        if not item_name:
            logger.warning(
                "Skipping PDF JC %s because item description "
                "could not be extracted",
                job_card_no,
            )
            continue

        part_name = extract_part_name_from_item_desc(
            item_name
        )

        material = raw_material_desc

        row = common_preview_row({
            "job_card_no": job_card_no,
            "so_no": so_no,
            "customer_name": "",
            "parent_code": "",
            "work_order_no": work_order_no,
            "so_date": job_date,
            "job_card_date": job_date,
            "child_code": child_code,
            "assembly_name": assembly_name,
            "item_name": item_name,
            "size": size,
            "material": material,
            "so_qty": qty,
            "stock": "",
            "plan_qty": qty,
            "part": part_name,
            "dia": "",
            "length": "",
            "wip_status": "Drawing",
            "total_days": "0",
            "delivery_date": "",
        }, existing)

        # PDF-only source metadata.
        # These values are returned to preview but are not persisted
        # by the current upload_confirm endpoint.
        row.update({
            "erp_created_by": created_by,
            "bom_no": bom_no,
            "bom_description": bom_description,
            "drawing_no": drawing_no,
            "drawing_rev": drawing_rev,
            "raw_material_code": raw_material_code,
            "raw_material_uom": raw_material_uom,
            "raw_material_qty": raw_material_qty,
            "cutting_size": cutting_size,
            "source_processes": processes,
            "pdf_item_details_has_child_c": item_details_has_child_c,
        })

        preview.append(row)

    logger.info(
        "Parsed %s Job Card row(s) from PDF",
        len(preview),
    )

    return preview
