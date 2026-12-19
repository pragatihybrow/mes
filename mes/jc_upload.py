"""Job card PDF upload: preview and review staging.

Ported from the Flask server:
  _upload_preview_job_cards_impl   -> upload_preview()          (PDF path only)
  parse_job_card_file              -> parse_job_card_file()
  _central_review_preview_pdf      -> central_review_preview()
  review_parent_links              -> review_parent_links()
  _review_master_steps             -> review_master_steps()

Deliberate deviations, each one a decision rather than an oversight:

  1. PDF only. The Flask function also accepts CSV and Excel job card files
     and SO mapping sheets. That is roughly 2,000 lines of spreadsheet
     heuristics and is not in scope, so a non-PDF upload is refused with a
     clear message instead of being silently mishandled.

  2. No pause gate. Flask wraps this path in _jc_review_paused(), which reads
     a .jms_jc_review_paused marker file and is currently switched ON in
     production, disabling review entirely. Review is always on here.

  3. process_master_sync is always absent. Flask populates it from the CSV
     path only, which is not ported.
"""

import hashlib
import json
import os
import uuid

import frappe

from mes.job_card_rules import (
    dedupe_processes,
    normalize_text,
    sequence_process_key,
)
from mes.pdf_parser import parse_pdf_job_card_format
from mes.route_rules import incoming_process_name

BL = "`tabMES BOM Link`"
IT = "`tabMES Item`"
JC = "`tabMES Job Card`"
ST = "`tabMES Item Process Route Step`"
RV = "`tabMES Job Card Upload Review`"

REVIEW_FIELDS = (
    "review_token", "job_card_no", "so_no", "customer_name", "bom_no",
    "parent_code", "child_code", "item_name", "source_file",
    "uploaded_processes", "master_processes", "route_signature",
    "review_status", "review_decision", "review_remark", "is_resolved",
    "reviewed_by", "reviewed_at", "preview_payload", "legacy_id",
)

# Statuses that need no human decision.
AUTO_RESOLVED = ("MATCH", "REUSED_APPROVAL", "DUPLICATE")


# --------------------------------------------------------------------------
# lookups
# --------------------------------------------------------------------------

def review_process_key(value):
    return sequence_process_key(incoming_process_name(normalize_text(value)))


def route_signature(processes):
    payload = json.dumps(
        [review_process_key(p) for p in (processes or [])],
        ensure_ascii=False, separators=(",", ":"),
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def review_master_steps(item_code):
    """Ordered Process Master route, () when the item has none."""
    rows = frappe.db.sql(
        "select mes_process from " + ST + " where parent = %s order by step_no, name",
        (item_code,), as_dict=True)
    return tuple(r["mes_process"] for r in rows)


def item_exists(item_code):
    rows = frappe.db.sql(
        "select item_code, item_description from " + IT
        + " where item_code = %s limit 1", (item_code,), as_dict=True)
    return rows[0] if rows else None


def review_parent_links_detailed(bom_no, child_code, context_parent=""):
    """Verified MAKE parent/BOM pairs. Never picks between valid parents.

    Returns (parent_code, status, candidates, parent_links), the fourth being
    the (parent_code, bom_no) pairs the review screen builds BOM trees from.
    """
    bom_no = normalize_text(bom_no)
    child_code = normalize_text(child_code)
    context_parent = normalize_text(context_parent)

    if not child_code:
        return "", "CHILD_REQUIRED", [], []

    rows = frappe.db.sql(
        "select distinct parent_code, bom_no from " + BL + " where child_code = %s"
        " and parent_code <> child_code and make_buy = 'A'"
        " and parent_code is not null and trim(parent_code) <> ''",
        (child_code,), as_dict=True)

    links = sorted({(normalize_text(r["parent_code"]), normalize_text(r["bom_no"]))
                    for r in rows if normalize_text(r["parent_code"])})
    exact = [p for p in links if bom_no and p[1] == bom_no]

    own_bom = False
    if bom_no:
        own_bom = bool(frappe.db.sql(
            "select 1 from " + BL + " where parent_code = %s and bom_no = %s limit 1",
            (child_code, bom_no)))

    # An uploaded SFG BOM is normally its own BOM, not the FG's BOM.
    valid = links if own_bom else exact
    if not valid:
        return ("", "BOM_LINK_UNVERIFIED" if links else "PARENT_NOT_FOUND",
                sorted({p[0] for p in links}), [])

    parents = sorted({p[0] for p in valid})
    if context_parent in parents:
        valid = [p for p in valid if p[0] == context_parent]
        return (context_parent,
                "SFG_BOM_CONTEXT" if own_bom else "EXACT_BOM_CONTEXT",
                parents, valid)
    if len(parents) == 1:
        return parents[0], "SFG_BOM" if own_bom else "EXACT_BOM", parents, valid
    return "", "MULTIPLE_PARENTS", parents, valid


def review_parent_links(bom_no, child_code, context_parent=""):
    """Three-member form used by the upload preview."""
    pc, status, candidates, _links = review_parent_links_detailed(
        bom_no, child_code, context_parent)
    return pc, status, candidates


# --------------------------------------------------------------------------
# parse one uploaded file
# --------------------------------------------------------------------------

def parse_job_card_file(raw_bytes, uploaded_filename, existing):
    ext = os.path.splitext(uploaded_filename)[1].lower()
    if ext != ".pdf":
        raise ValueError(
            uploaded_filename + ": only PDF job cards are supported here. "
            "Spreadsheet and SO mapping uploads are not ported yet.")

    preview = parse_pdf_job_card_format(raw_bytes, existing)
    if not preview:
        raise ValueError(
            uploaded_filename + ": No readable NMTG Job Card found in PDF.")

    fixed_keys = {sequence_process_key(n) for n in
                  ("Drawing", "Raw Material", "Cutting", "Quality Check",
                   "Store", "Assembly")}

    for row in preview:
        # PDF_SOURCE_OF_TRUTH_PREVIEW_V1: for a child-C item the preview's
        # process state comes from the PDF, never from Process Master.
        if row.get("pdf_item_details_has_child_c"):
            actual = dedupe_processes([
                normalize_text(p) for p in (row.get("source_processes") or [])
                if normalize_text(p)
                and sequence_process_key(p) not in fixed_keys
            ])
            row["wip_status"] = actual[0] if actual else "Quality Check"
        row["source_file"] = uploaded_filename

    return preview


# --------------------------------------------------------------------------
# compare every row against Process Master and stage the review rows
# --------------------------------------------------------------------------

def classify_rows(all_preview):
    """Set review_status and friends on each row. No writes."""
    for row in all_preview:
        row["uploaded_processes"] = [
            incoming_process_name(normalize_text(p))
            for p in (row.get("source_processes") or []) if normalize_text(p)
        ]

    # PARENT_FROM_BOM_CHILD_LOOKUP: verified immediate BOM parent.
    for row in all_preview:
        pc, status, _candidates = review_parent_links(
            row.get("bom_no"), row.get("child_code"), row.get("parent_code"))
        # Never promote an unverified BOM candidate over existing SO context.
        if pc and not row.get("parent_code"):
            row["parent_code"] = pc
        row["bom_parent_status"] = status

    for row in all_preview:
        item_code = normalize_text(row.get("child_code"))
        uploaded = row["uploaded_processes"]

        row["review_status"] = ""
        row["review_import_allowed"] = False
        row["master_processes"] = []
        row["missing_processes"] = []
        row["extra_processes"] = []

        bom_no = normalize_text(row.get("bom_no"))
        parent_code = normalize_text(row.get("parent_code"))
        sig = route_signature(uploaded)

        # REUSE_PREVIOUS_APPROVAL
        if bom_no and parent_code and item_code:
            prev = frappe.db.sql(
                "select name from " + RV + " where bom_no = %s and parent_code = %s"
                " and child_code = %s and route_signature = %s and is_resolved = 1"
                " and (review_decision = 'APPROVED' or review_status = 'MATCH')"
                " order by creation desc limit 1",
                (bom_no, parent_code, item_code, sig), as_dict=True)

            if prev:
                current = review_master_steps(item_code)
                if current and ([review_process_key(s) for s in current]
                                == [review_process_key(p) for p in uploaded]):
                    row["master_processes"] = list(current)
                    row["review_status"] = "REUSED_APPROVAL"
                    row["review_import_allowed"] = True
                    row["review_message"] = (
                        "Previously approved BOM, parent, child and process "
                        "route reused.")
                    row["reused_review_id"] = prev[0]["name"]
                    continue

        if not item_code:
            row["review_status"] = "ITEM_CODE_REQUIRED"
            row["review_message"] = "Child item code is missing."
            continue

        if not item_exists(item_code):
            row["review_status"] = "NEW_ITEM_REVIEW_REQUIRED"
            row["review_message"] = "New item requires Process Master approval."
            continue

        master = list(review_master_steps(item_code))
        row["master_processes"] = master

        if not master:
            row["review_status"] = "PROCESS_ROUTE_NOT_FOUND"
            row["review_message"] = (
                "Item exists, but no Process Master route is configured.")
            continue

        uploaded_keys = [review_process_key(p) for p in uploaded]
        master_keys = [review_process_key(p) for p in master]

        remaining_uploaded = list(uploaded_keys)
        missing = []
        for i, key in enumerate(master_keys):
            if key in remaining_uploaded:
                remaining_uploaded.remove(key)
            else:
                missing.append(master[i])

        remaining_master = list(master_keys)
        extra = []
        for i, key in enumerate(uploaded_keys):
            if key in remaining_master:
                remaining_master.remove(key)
            else:
                extra.append(uploaded[i])

        row["missing_processes"] = missing
        row["extra_processes"] = extra

        if uploaded_keys == master_keys:
            row["review_status"] = "MATCH"
            row["review_import_allowed"] = True
            row["review_message"] = (
                "Uploaded process route matches Process Master.")
        elif missing:
            row["review_status"] = "MISSING_PROCESS"
            row["review_message"] = (
                "Uploaded process route is missing approved processes.")
        elif extra:
            row["review_status"] = "EXTRA_PROCESS"
            row["review_message"] = (
                "Uploaded process route contains extra processes.")
        else:
            row["review_status"] = "ORDER_MISMATCH"
            row["review_message"] = (
                "Uploaded and Process Master process order differs.")

    # ALREADY_IMPORTED_JOB_CARD_RULE: an existing job card is a duplicate and
    # must not be reviewed again.
    for row in all_preview:
        if row.get("is_duplicate"):
            row["review_status"] = "DUPLICATE"
            row["review_message"] = (
                "Job Card already exists and does not require review again.")
            row["master_processes"] = row.get("master_processes") or []

    return all_preview


def stage_reviews(all_preview):
    """Write one review row per preview row. Returns the batch token.

    legacy_id carries an integer id because the review screen requires one
    (jc_review.js rejects any record whose id is not a positive integer).
    Same approach already used for new BOM links.
    """
    token = uuid.uuid4().hex

    next_id = (frappe.db.sql(
        "select coalesce(max(legacy_id), 0) from " + RV)[0][0] or 0) + 1

    for row in all_preview:
        doc = frappe.get_doc({
            "doctype": "MES Job Card Upload Review",
            "legacy_id": next_id,
            "review_token": token,
            "job_card_no": normalize_text(row.get("job_card_no")),
            "so_no": normalize_text(row.get("so_no")) or None,
            "customer_name": normalize_text(row.get("customer_name")) or None,
            "bom_no": normalize_text(row.get("bom_no")) or None,
            "parent_code": normalize_text(row.get("parent_code")) or None,
            "child_code": normalize_text(row.get("child_code")) or None,
            "item_name": normalize_text(row.get("item_name")) or None,
            "source_file": normalize_text(row.get("source_file")) or None,
            "uploaded_processes": json.dumps(row.get("uploaded_processes") or []),
            "master_processes": json.dumps(row.get("master_processes") or []),
            "route_signature": route_signature(row.get("uploaded_processes")),
            "review_status": (normalize_text(row.get("review_status"))
                              or "REVIEW_REQUIRED"),
            "is_resolved": 0,
            "preview_payload": json.dumps(row, ensure_ascii=False, default=str),
        })
        doc.insert(ignore_permissions=True)
        next_id += 1

    # AUTO_RESOLVE_MATCH_REVIEWS: exact matches need no manual review.
    frappe.db.sql(
        "update " + RV + " set review_decision = 'APPROVED', is_resolved = 1,"
        " review_remark = 'Uploaded process route matches Process Master.',"
        " reviewed_by = 'System', reviewed_at = %s"
        " where review_token = %s and review_status in ('MATCH','REUSED_APPROVAL','DUPLICATE')",
        (frappe.utils.now(), token))

    return token


# --------------------------------------------------------------------------
# endpoint: POST /api/job_card/upload_preview
# --------------------------------------------------------------------------

def upload_preview(**kwargs):
    files = []
    if frappe.request is not None:
        files = frappe.request.files.getlist("files") or []
        if not files and frappe.request.files.get("file"):
            files = [frappe.request.files.get("file")]

    if not files:
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "error": "No files uploaded."}

    existing = {normalize_text(r[0]) for r in
                frappe.db.sql("select job_card_no from " + JC)}

    all_preview = []
    file_errors = []

    for f in files:
        filename = f.filename or "uploaded file"
        try:
            all_preview.extend(parse_job_card_file(f.read(), filename, existing))
        except Exception as exc:
            file_errors.append(filename + ": " + str(exc))

    if not all_preview:
        frappe.local.response["http_status_code"] = 400
        return {
            "success": False,
            "error": " | ".join(file_errors) if file_errors
            else "Please check the uploaded file.",
        }

    classify_rows(all_preview)
    token = stage_reviews(all_preview)

    response = {
        "success": True,
        "review_token": token,
        "preview": all_preview,
        "new_count": sum(1 for r in all_preview if not r.get("is_duplicate")),
        "dup_count": sum(1 for r in all_preview if r.get("is_duplicate")),
    }
    if file_errors:
        response["file_errors"] = file_errors
    return response


# --------------------------------------------------------------------------
# self test: verify the DocType and the whole chain, writing nothing
# --------------------------------------------------------------------------

@frappe.whitelist()
def selftest(folder="~/jc_pdfs"):
    """bench --site <site> execute mes.jc_upload.selftest"""
    ok = True

    meta = frappe.get_meta("MES Job Card Upload Review")
    have = {df.fieldname for df in meta.fields}
    missing = [f for f in REVIEW_FIELDS if f not in have]
    if missing:
        ok = False
        print("  FAIL  DocType is missing fields:", ", ".join(missing))
    else:
        print("  OK    DocType has all %d fields" % len(REVIEW_FIELDS))

    folder = os.path.expanduser(folder)
    names = sorted(f for f in os.listdir(folder) if f.lower().endswith(".pdf"))
    existing = {normalize_text(r[0]) for r in
                frappe.db.sql("select job_card_no from " + JC)}

    rows = []
    for name in names:
        try:
            rows.extend(parse_job_card_file(
                open(os.path.join(folder, name), "rb").read(), name, existing))
        except Exception as exc:
            ok = False
            print("  FAIL  %s: %s" % (name, exc))

    classify_rows(rows)

    totals = {}
    for r in rows:
        totals[r["review_status"]] = totals.get(r["review_status"], 0) + 1
        print("  %-10s %-12s %-14s %-24s parent=%s"
              % (r.get("source_file"), r.get("job_card_no"),
                 r.get("child_code"), r["review_status"],
                 r.get("bom_parent_status")))

    print()
    print("  rows: %d   (nothing was written)" % len(rows))
    for status, n in sorted(totals.items(), key=lambda kv: -kv[1]):
        print("    %-24s %d" % (status, n))
    print("\n  %s" % ("SELFTEST PASSED" if ok else "SELFTEST FAILED"))
    return ok
