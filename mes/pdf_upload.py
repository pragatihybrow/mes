"""Job card PDF upload: parse, then compare against Process Master.

Ported from the Flask server:
  - parse_pdf_job_card_format  -> mes.pdf_parser (byte-identical, see that file)
  - /api/job_card/review/compare -> review_compare() below, same statuses and
    the same response shape.

The comparison is sequence-sensitive. MATCH means the normalised keys of the
uploaded route equal the master route's keys in the same order. Anything else
is a reason the upload needs review.
"""

import frappe

from mes.job_card_rules import (
    build_pdf_timeline,
    is_child_c_item,
    normalize_text,
    pdf_reference_names,
    sequence_process_key,
)
from mes.pdf_parser import parse_pdf_job_card_format
from mes.route_rules import incoming_process_name

IT = "`tabMES Item`"
PR = "`tabMES Process`"
ST = "`tabMES Item Process Route Step`"


# --------------------------------------------------------------------------
# database lookups, kept small and separate so the logic can be tested alone
# --------------------------------------------------------------------------

def item_exists(item_code):
    rows = frappe.db.sql(
        "select item_code, item_description from " + IT + " where item_code = %s limit 1",
        (item_code,),
        as_dict=True,
    )
    return rows[0] if rows else None


def master_steps(item_code):
    """Ordered Process Master route for an item, or () when it has none."""
    rows = frappe.db.sql(
        "select mes_process from " + ST + " where parent = %s order by step_no, name",
        (item_code,),
        as_dict=True,
    )
    return tuple(r["mes_process"] for r in rows)


def all_process_names():
    return tuple(
        r[0] for r in frappe.db.sql("select process_name from " + PR + " order by process_name")
    )


# --------------------------------------------------------------------------
# comparison, pure
# --------------------------------------------------------------------------

def review_process_key(value):
    """Flask's _review_process_key: alias-normalise, then sequence key."""
    return sequence_process_key(incoming_process_name(normalize_text(value)))


def compare_routes(uploaded_processes, master_processes, item):
    """Flask's review/compare logic, with no I/O."""
    uploaded = [normalize_text(p) for p in uploaded_processes if normalize_text(p)]

    if item is None:
        return {
            "success": True,
            "status": "NEW_ITEM_REVIEW_REQUIRED",
            "import_allowed": False,
            "uploaded_processes": uploaded,
            "master_processes": [],
            "missing_processes": [],
            "extra_processes": [],
            "message": "New item requires Process Master approval.",
        }

    master = list(master_processes)
    uploaded_keys = [review_process_key(p) for p in uploaded]
    master_keys = [review_process_key(p) for p in master]

    missing, extra = [], []

    remaining_uploaded = list(uploaded_keys)
    for i, key in enumerate(master_keys):
        if key in remaining_uploaded:
            remaining_uploaded.remove(key)
        else:
            missing.append(master[i])

    remaining_master = list(master_keys)
    for i, key in enumerate(uploaded_keys):
        if key in remaining_master:
            remaining_master.remove(key)
        else:
            extra.append(uploaded[i])

    if not master:
        status, allowed = "PROCESS_ROUTE_NOT_FOUND", False
    elif uploaded_keys == master_keys:
        status, allowed = "MATCH", True
    elif missing:
        status, allowed = "MISSING_PROCESS", False
    elif extra:
        status, allowed = "EXTRA_PROCESS", False
    else:
        status, allowed = "ORDER_MISMATCH", False

    return {
        "success": True,
        "status": status,
        "item_description": item.get("item_description"),
        "import_allowed": allowed,
        "uploaded_processes": uploaded,
        "master_processes": master,
        "missing_processes": missing,
        "extra_processes": extra,
        "message": (
            "Uploaded process route matches Process Master."
            if status == "MATCH"
            else "Uploaded process route requires review."
        ),
    }


# --------------------------------------------------------------------------
# endpoint: /api/job_card/review/compare
# --------------------------------------------------------------------------

def review_compare(**kwargs):
    item_code = normalize_text(kwargs.get("item_code"))
    uploaded = kwargs.get("uploaded_processes") or []

    if isinstance(uploaded, str):
        import json as _json

        try:
            uploaded = _json.loads(uploaded)
        except (TypeError, ValueError):
            uploaded = [uploaded]

    if not item_code:
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "status": "ITEM_CODE_REQUIRED",
                "error": "Item code is required."}

    if not isinstance(uploaded, list):
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "status": "INVALID_PROCESS_LIST",
                "error": "uploaded_processes must be a list."}

    item = item_exists(item_code)
    result = compare_routes(uploaded, master_steps(item_code) if item else (), item)
    result["item_code"] = item_code
    return result


# --------------------------------------------------------------------------
# parse a PDF and compare every job card it contains
# --------------------------------------------------------------------------

def parse_and_compare(raw_bytes, source_file=""):
    """Parse one PDF, then compare each job card's route to Process Master."""
    rows = parse_pdf_job_card_format(raw_bytes, {})
    processes = all_process_names()
    out = []

    for row in rows:
        item_code = normalize_text(row.get("child_code"))
        uploaded = list(row.get("source_processes") or [])
        master = master_steps(item_code) if item_code else ()
        item = item_exists(item_code) if item_code else None

        comparison = compare_routes(uploaded, master, item)
        comparison["item_code"] = item_code

        child_c = is_child_c_item(row.get("item_name"))
        timeline = build_pdf_timeline(
            uploaded,
            child_c=child_c,
            reference_names=pdf_reference_names(master, processes),
        )

        out.append({
            "source_file": source_file,
            "job_card_no": row.get("job_card_no"),
            "so_no": row.get("so_no"),
            "work_order_no": row.get("work_order_no"),
            "bom_no": row.get("bom_no"),
            "item_code": item_code,
            "item_name": row.get("item_name"),
            "is_child_c": child_c,
            "uploaded_processes": uploaded,
            "master_processes": list(master),
            "timeline": timeline,
            "comparison": comparison,
        })

    return out


@frappe.whitelist()
def report(folder="~/jc_pdfs"):
    """Parse every PDF in a folder and print a comparison summary.

    bench --site <site> execute mes.pdf_upload.report --kwargs "{'folder':'~/jc_pdfs'}"
    """
    import os

    folder = os.path.expanduser(folder)
    files = sorted(f for f in os.listdir(folder) if f.lower().endswith(".pdf"))
    if not files:
        print("No PDFs in", folder)
        return

    totals = {}
    failures = []

    for name in files:
        path = os.path.join(folder, name)
        try:
            results = parse_and_compare(open(path, "rb").read(), source_file=name)
        except Exception as exc:
            failures.append((name, type(exc).__name__ + ": " + str(exc)))
            print("%-10s PARSE FAILED  %s" % (name, exc))
            continue

        if not results:
            failures.append((name, "no job cards found"))
            print("%-10s no job cards found" % name)
            continue

        for r in results:
            status = r["comparison"]["status"]
            totals[status] = totals.get(status, 0) + 1
            print("%-10s %-12s %-14s %-22s steps pdf=%d master=%d timeline=%d"
                  % (name, r["job_card_no"], r["item_code"], status,
                     len(r["uploaded_processes"]), len(r["master_processes"]),
                     len(r["timeline"])))
            c = r["comparison"]
            if c["missing_processes"]:
                print("           missing from PDF :", ", ".join(c["missing_processes"]))
            if c["extra_processes"]:
                print("           extra in PDF     :", ", ".join(c["extra_processes"]))

    print()
    print("files:", len(files), " parse failures:", len(failures))
    for status, n in sorted(totals.items(), key=lambda kv: -kv[1]):
        print("  %-24s %d" % (status, n))
    for name, why in failures:
        print("  FAILED", name, "-", why)
