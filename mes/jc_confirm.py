"""Job card upload confirm: create job cards from an approved review batch.

Ported from the Flask server:
  _central_review_confirm_pdf   -> upload_confirm()
  _review_import_snapshot       -> import_snapshot()
  _fresh_jc_execution_route     -> fresh_execution_route()
  _insert_fresh_master_timeline -> insert_master_timeline()
  normalize_cutting_size        -> normalize_cutting_size()  (verbatim)
  safe_int, remaining_days_from_delivery (verbatim)

Deliberate deviations, each a decision rather than an oversight:

  1. No Cutting Plan creation. Flask prepares a draft cutting plan inside a
     savepoint when the route contains Cutting. routes/cutting_plan is not
     migrated, so that block is omitted. Flask already treats its failure as
     non-fatal, so omitting it cannot change whether an import succeeds.

  2. The Child-C quality gate is not migrated. Flask's _fresh_jc_initial_start
     consults _get_pending_c_child_gate_rows and child_c_gate_overrides to
     decide whether the first process starts immediately. For any item that is
     not a pending -C child that gate returns no rows and the answer is True,
     so True is used here. Revisit when the quality check module is migrated.

  3. Two tables become one document. Flask writes job_cards and
     job_card_items separately; MES Job Card carries its items as a child
     table, so both are written as one document.

  4. process_default_days is read from MES Process.default_days, which is
     where that data landed during migration.
"""

import json
import re
from datetime import date, datetime, timedelta

import frappe

from mes.bom_master import ROUTE_STEPS

from mes.shop_masters import OPERATIONS

from mes.work_order import create_work_order

from mes.job_card_rules import normalize_text, sequence_process_key
from mes.route_rules import (
    RouteError,
    build_execution_route,
    check_master_steps,
    child_c_policy,
    incoming_process_name,
    process_key,
)

JC = "`tabMES Job Card`"
PD = "`tabMES Job Card Process Day`"
PR = OPERATIONS
RV = "`tabMES Job Card Upload Review`"
ST = ROUTE_STEPS

IMPORTABLE = ("MATCH", "REUSED_APPROVAL")


# --------------------------------------------------------------------------
# small helpers, ported verbatim
# --------------------------------------------------------------------------

def safe_int(val, default=0):
    """Tolerates float-formatted strings like '2.0'."""
    try:
        if val in (None, ""):
            return default
        return int(float(val))
    except (ValueError, TypeError):
        return default


def remaining_days_from_delivery(delivery_date):
    if not delivery_date:
        return 0
    try:
        if isinstance(delivery_date, str):
            delivery_dt = datetime.strptime(delivery_date[:10], "%Y-%m-%d").date()
        elif hasattr(delivery_date, "date") and not isinstance(delivery_date, date):
            delivery_dt = delivery_date.date()
        else:
            delivery_dt = delivery_date
        return (delivery_dt - date.today()).days
    except Exception:
        return 0


def normalize_cutting_size(value):
    """Canonical NMTG cutting size, e.g. '23.50mm' -> '23.5 MM'."""
    if value is None:
        return None
    s = str(value).replace("\u00a0", " ").strip()
    if not s:
        return None
    if s.lower() in ("nan", "none", "null", "nat", "-"):
        return None
    s = re.sub(r"/\s*nan\s*$", "", s, flags=re.IGNORECASE).strip()
    patterns = (
        r"^\s*(\d+(?:\.\d+)?)\s*mm\s*$",
        r"^\s*CUTTING\s*SIZE\s*[-:]?\s*(\d+(?:\.\d+)?)\s*(?:mm)?\s*$",
        r"^\s*(\d+(?:\.\d+)?)\s*$",
    )
    for pattern in patterns:
        match = re.match(pattern, s, flags=re.IGNORECASE)
        if not match:
            continue
        num = match.group(1)
        if "." in num:
            num = num.rstrip("0").rstrip(".")
        return num + " MM"
    return s


# --------------------------------------------------------------------------
# route reading
# --------------------------------------------------------------------------

def master_route_names(item_code):
    """Validated Process Master route, the port of Flask's load_master_route.

    check_master_steps is the ported step loop, so the PM-02..PM-06 checks
    are applied here exactly as the Process Master screen applies them.
    """
    rows = frappe.db.sql(
        "select step_no, mes_process, name from " + ST + " where parent = %s",
        (item_code,), as_dict=True)
    steps = [(r["step_no"], r["mes_process"], r["name"]) for r in rows]
    return tuple(name for _pos, name in check_master_steps(item_code, steps))


def fresh_execution_route(child_code, item_name, uploaded_processes=None):
    """An approved route. No legacy or PDF fallback. Writes nothing."""
    from mes.jc_upload import review_process_key

    master = master_route_names(child_code)

    if uploaded_processes is not None:
        if ([review_process_key(p) for p in uploaded_processes]
                != [review_process_key(p) for p in master]):
            raise RouteError("PROCESS_MASTER_CHANGED_REVIEW_AGAIN: " + child_code)

    # The approved master must already use the new labels before a JC is made.
    # Existing execution records are deliberately not renamed.
    for name in master:
        if incoming_process_name(name) != " ".join(name.split()):
            raise RouteError("PROCESS_MASTER_NAMING_UPDATE_REQUIRED: " + child_code)

    route = build_execution_route(master, child_c=child_c_policy([item_name]))

    # Allow genuine repeated operations, reject ambiguous naming.
    identities = {}
    for name in route:
        key = review_process_key(name)
        identity = process_key(name)
        if not key or (key in identities and identities[key] != identity):
            raise RouteError("AMBIGUOUS_PROCESS_NAMES: " + child_code)
        identities[key] = identity

    return route


def insert_master_timeline(job_card_doc, item_name, route):
    """Insert the process day rows for a newly created JC. Returns total days."""
    jc_no = job_card_doc.job_card_no

    if frappe.db.sql("select name from " + PD + " where job_card = %s limit 1",
                     (job_card_doc.name,)):
        raise RouteError("EXISTING_EXECUTION_ROUTE_PROTECTED: " + jc_no)

    defaults = {sequence_process_key(r["process_name"]): int(r["default_days"] or 0)
                for r in frappe.db.sql(
                    "select process_name, default_days from " + PR, as_dict=True)}

    for old_name, new_name in (("CNC Machining", "Finish Operation"),
                               ("CNC Machining 2st Side", "CNC Machining 2nd Side")):
        old_key = sequence_process_key(old_name)
        new_key = sequence_process_key(new_name)
        if old_key in defaults:
            defaults.setdefault(new_key, defaults[old_key])

    # PORT: the Child-C quality gate is not migrated; see the module header.
    start = True

    total = 0
    for idx, name in enumerate(route):
        days = defaults.get(sequence_process_key(name), 0)
        total += days
        frappe.get_doc({
            "doctype": "MES Job Card Process Day",
            "job_card": job_card_doc.name,
            "process_name": name,
            "days": days,
            "is_completed": 0,
            "in_time": frappe.utils.now() if (idx == 0 and start) else None,
        }).insert(ignore_permissions=True)

    if job_card_doc.items:
        frappe.db.set_value("MES Job Card Item", job_card_doc.items[0].name,
                            "total_days", total, update_modified=False)
    return total


def import_snapshot(approval, jc_no, child_code):
    """Recover the originally parsed fields. Never invent missing JC data."""
    snapshot = approval.get("preview_payload")
    if isinstance(snapshot, str):
        try:
            snapshot = json.loads(snapshot)
        except (ValueError, TypeError):
            snapshot = None
    if not isinstance(snapshot, dict):
        raise RouteError("Original upload data unavailable for " + jc_no
                         + ". Re-upload the PDF.")
    if (normalize_text(snapshot.get("job_card_no")) != jc_no
            or normalize_text(snapshot.get("child_code")) != child_code):
        raise RouteError("Original upload identity mismatch: " + jc_no)
    name = normalize_text(snapshot.get("item_name"))
    if not name or name != normalize_text(approval.get("item_name")):
        raise RouteError("Original upload item name missing or inconsistent: " + jc_no)
    qty = safe_int(snapshot.get("plan_qty"), default=None)
    if qty is None or qty <= 0:
        raise RouteError("Original upload quantity missing or invalid: " + jc_no)
    return dict(snapshot)


# --------------------------------------------------------------------------
# endpoint: POST /api/job_card/upload_confirm
# --------------------------------------------------------------------------

def _stored_processes(value):
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except (ValueError, TypeError):
            return []
    if not isinstance(value, list):
        return []
    return [normalize_text(p) for p in value if normalize_text(p)]


def _review_row(token, jc_no, child_code, for_update=False):
    rows = frappe.db.sql(
        "select name, review_status, is_resolved, uploaded_processes,"
        " item_name, preview_payload from " + RV
        + " where review_token = %s and job_card_no = %s"
        "   and coalesce(child_code, '') = %s limit 1"
        + (" for update" if for_update else ""),
        (token, jc_no, child_code), as_dict=True)
    return rows[0] if rows else None


def upload_confirm(**kwargs):
    from mes.jc_upload import item_exists, review_process_key

    rows = kwargs.get("rows") or []
    token = normalize_text(kwargs.get("review_token"))

    if not rows:
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "error": "No data to save"}

    if not token:
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "status": "REVIEW_TOKEN_REQUIRED",
                "error": "A valid review token is required before import."}

    # ---- REVIEW_MECHANISM_TOKEN_VALIDATION ------------------------------
    if not frappe.db.sql("select name from " + RV
                         + " where review_token = %s limit 1", (token,)):
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "status": "INVALID_REVIEW_TOKEN",
                "error": "The supplied review token was not found."}

    mismatches = []
    for row in rows:
        jc_no = normalize_text(row.get("job_card_no"))
        item_code = normalize_text(row.get("child_code"))
        review = _review_row(token, jc_no, item_code)

        if not review:
            mismatches.append({"job_card_no": jc_no, "child_code": item_code})
            continue
        if int(review.get("is_resolved") or 0) != 1:
            mismatches.append({
                "job_card_no": jc_no, "child_code": item_code,
                "review_status": normalize_text(review.get("review_status")),
                "reason": "REVIEW_NOT_RESOLVED"})
            continue

        submitted = [normalize_text(p) for p in (row.get("uploaded_processes") or [])
                     if normalize_text(p)]
        if submitted != _stored_processes(review.get("uploaded_processes")):
            mismatches.append({"job_card_no": jc_no, "child_code": item_code,
                               "reason": "REVIEWED_PROCESS_ROUTE_CHANGED"})

    if mismatches:
        frappe.local.response["http_status_code"] = 400
        unresolved = [m for m in mismatches if m.get("reason") == "REVIEW_NOT_RESOLVED"]
        if unresolved:
            return {"success": False, "status": "REVIEW_NOT_RESOLVED",
                    "error": "One or more submitted rows are still pending "
                             "review resolution.",
                    "blocked_rows": unresolved}
        changed = [m for m in mismatches
                   if m.get("reason") == "REVIEWED_PROCESS_ROUTE_CHANGED"]
        if changed:
            return {"success": False, "status": "REVIEWED_PROCESS_ROUTE_CHANGED",
                    "error": "One or more submitted process routes differ from "
                             "the reviewed routes.",
                    "blocked_rows": changed}
        return {"success": False, "status": "REVIEW_TOKEN_ROW_MISMATCH",
                "error": "One or more submitted rows do not belong to the "
                         "supplied review token.",
                "mismatched_rows": mismatches}

    # ---- REVIEW_MECHANISM_IMPORT_GATE -----------------------------------
    # Revalidate every row directly against Process Master. Never trust the
    # review_status the frontend sent.
    blocked = []
    for row in rows:
        jc_no = normalize_text(row.get("job_card_no"))
        item_code = normalize_text(row.get("child_code"))
        uploaded = [normalize_text(p) for p in (row.get("uploaded_processes") or [])
                    if normalize_text(p)]

        if frappe.db.exists("MES Job Card", {"job_card_no": jc_no}):
            continue  # already imported, no production writes

        if not item_code:
            blocked.append({"job_card_no": jc_no, "child_code": item_code,
                            "review_status": "ITEM_CODE_REQUIRED",
                            "review_message": "Child item code is missing."})
            continue

        if not item_exists(item_code):
            blocked.append({"job_card_no": jc_no, "child_code": item_code,
                            "review_status": "NEW_ITEM_REVIEW_REQUIRED",
                            "review_message": "New item requires Process "
                                              "Master approval."})
            continue

        try:
            master = list(master_route_names(item_code))
        except RouteError:
            master = []

        if not master:
            blocked.append({"job_card_no": jc_no, "child_code": item_code,
                            "review_status": "PROCESS_ROUTE_NOT_FOUND",
                            "review_message": "Item exists, but no Process "
                                              "Master route is configured."})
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

        if uploaded_keys == master_keys:
            continue
        if missing:
            status, message = ("MISSING_PROCESS",
                               "Uploaded route is missing: " + ", ".join(missing))
        elif extra:
            status, message = ("EXTRA_PROCESS",
                               "Uploaded route contains extra: " + ", ".join(extra))
        else:
            status, message = ("ORDER_MISMATCH",
                               "Uploaded and Process Master process order differs.")
        blocked.append({"job_card_no": jc_no, "child_code": item_code,
                        "review_status": status, "review_message": message})

    if blocked:
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "status": "IMPORT_BLOCKED_BY_REVIEW",
                "error": "%d job card(s) require review before import."
                         % len(blocked),
                "blocked_count": len(blocked), "blocked_rows": blocked}

    # ---- import ---------------------------------------------------------
    inserted = updated = errors = skipped = 0
    imported_keys = []
    work_order_errors = []

    try:
        for r in rows:
            jc_no = (r.get("job_card_no") or "").strip()
            if not jc_no:
                raise RouteError("JOB_CARD_REQUIRED")

            child_code = normalize_text(r.get("child_code"))

            try:
                # Within one transaction this also catches a job card that
                # appears twice in the same batch.
                if frappe.db.exists("MES Job Card", {"job_card_no": jc_no}):
                    skipped += 1
                    continue

                approval = _review_row(token, jc_no, child_code, for_update=True)
                if (not approval or not approval.get("is_resolved")
                        or approval.get("review_status") not in IMPORTABLE):
                    raise RouteError("REVIEW_REQUIRED: " + jc_no)

                submitted = [normalize_text(p)
                             for p in (r.get("uploaded_processes") or [])
                             if normalize_text(p)]
                if submitted != _stored_processes(approval.get("uploaded_processes")):
                    raise RouteError("REVIEWED_PROCESS_ROUTE_CHANGED: " + jc_no)

                r = import_snapshot(approval, jc_no, child_code)

                delivery_date = r.get("delivery_date") or None
                if not delivery_date:
                    delivery_date = (date.today()
                                     + timedelta(days=30)).strftime("%Y-%m-%d")

                route = fresh_execution_route(child_code, r.get("item_name"),
                                              submitted)

                # The Data View grid requires a positive integer item id,
                # so each item row carries one in legacy_id.
                next_item_id = (frappe.db.sql(
                    "select coalesce(max(legacy_id), 0) from "
                    "`tabMES Job Card Item`")[0][0] or 0) + 1

                doc = frappe.get_doc({
                    "doctype": "MES Job Card",
                    "job_card_no": jc_no,
                    "so_no": r.get("so_no"),
                    "customer_name": r.get("customer_name") or "",
                    "work_order_no": r.get("work_order_no") or "",
                    "parent_code": r.get("parent_code") or "",
                    "so_date": r.get("so_date") or None,
                    "job_card_date": r.get("job_card_date") or None,
                    "child_code": child_code,
                    "assembly_name": r.get("assembly_name"),
                    "final_status": "Pending",
                    "items": [{
                        "legacy_id": next_item_id,
                        "item_name": r.get("item_name"),
                        "material": r.get("material"),
                        "so_qty": safe_int(r.get("so_qty")),
                        "job_card_qty": safe_int(r.get("plan_qty"), default=None),
                        "advance_stock": r.get("advance_stock") or None,
                        "wip_status": "Drawing",
                        "total_days": safe_int(r.get("total_days")),
                        "remaining_days": remaining_days_from_delivery(delivery_date),
                        "delivery_date": delivery_date,
                        "size": r.get("size") or "",
                        "part": r.get("part") or "",
                        "dia": r.get("dia") or "",
                        "length": r.get("length") or "",
                        "cutting_size": normalize_cutting_size(r.get("cutting_size")),
                    }],
                })
                doc.insert(ignore_permissions=True)
                inserted += 1

                insert_master_timeline(doc, r.get("item_name"), route)
                imported_keys.append((jc_no, child_code))

                # A missing BOM or warehouse must not block the job card import.
                frappe.db.savepoint("mes_wo")
                try:
                    create_work_order(doc)
                except Exception as exc:
                    frappe.db.rollback(save_point="mes_wo")
                    frappe.clear_messages()
                    work_order_errors.append({"job_card_no": jc_no, "error": str(exc)})

                # PORT: Flask prepares a draft Cutting Plan here when the
                # route contains Cutting. See the module header.

            except Exception as exc:
                raise RouteError("JC " + jc_no + ": " + str(exc)) from exc

        # Remove only successfully imported review rows, same transaction.
        for imported_jc_no, imported_child in imported_keys:
            frappe.db.sql(
                "delete from " + RV + " where review_token = %s"
                " and job_card_no = %s and coalesce(child_code, '') = %s"
                " and review_status in ('MATCH', 'REUSED_APPROVAL')"
                " and is_resolved = 1",
                (token, imported_jc_no, imported_child))

        frappe.db.commit()

    except Exception as exc:
        frappe.db.rollback()
        frappe.local.response["http_status_code"] = (
            400 if isinstance(exc, RouteError) else 500)
        return {"success": False, "error": str(exc),
                "status": "IMPORT_ROLLED_BACK"}

    return {
        "success": True,
        "message": "%d new job cards added, %d existing job cards skipped."
                   % (inserted, skipped)
                   + (" No Work Order for: " + "; ".join(
                       e["job_card_no"] + " (" + e["error"] + ")" for e in work_order_errors)
                      if work_order_errors else ""),
        "work_order_errors": work_order_errors,
        "inserted": inserted, "updated": updated,
        "errors": errors, "skipped": skipped,
    }