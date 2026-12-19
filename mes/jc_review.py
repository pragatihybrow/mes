"""Job card upload review: read the staged batch for the review screen.

Ported from the Flask server:
  get_upload_review_batch -> review_batch()
  review_fg_tree          -> fg_tree()
  review_bom_item         -> bom_item()

Deliberate deviations:

  1. so_mapping_master is not migrated, so the SO based disambiguation of a
     stored parent is skipped and context_parent is always "". Flask uses it
     only when a single SO maps to exactly one parent; without it such a row
     reports MULTIPLE_PARENTS instead of resolving. Nothing is mis-resolved,
     only left unresolved. Remove this note when SO mapping is migrated.

  2. legacy_id carries the integer id the review screen requires and is
     exposed as "id", so jc_review.js is unchanged. Frappe DocType names
     are hashes, which that screen rejects.
"""

import json

import frappe

from mes.job_card_rules import normalize_text
from mes.jc_upload import review_parent_links_detailed

BL = "`tabMES BOM Link`"
IT = "`tabMES Item`"
PR = "`tabMES Process`"
ST = "`tabMES Item Process Route Step`"
RV = "`tabMES Job Card Upload Review`"

BATCH_FIELDS = (
    "name", "review_token", "job_card_no", "so_no", "customer_name", "bom_no",
    "parent_code", "child_code", "item_name", "source_file",
    "uploaded_processes", "master_processes", "review_status",
    "review_decision", "review_remark", "is_resolved", "reviewed_by",
    "reviewed_at", "creation", "legacy_id",
)


def bom_item(code, cache):
    """Own BOMs, ordered route and outgoing links for a code, cached per call."""
    if code not in cache:
        rows = frappe.db.sql(
            "select item_code, item_description, item_type, material, size from "
            + IT + " where item_code = %s", (code,), as_dict=True)
        item = rows[0] if rows else {}

        edges = frappe.db.sql(
            "select b.bom_no, b.child_code, b.make_buy, b.is_alternate,"
            " b.quantity, b.uom, b.cutting_size, i.item_description,"
            " i.item_type, i.material, i.size"
            " from " + BL + " b left join " + IT + " i on i.item_code = b.child_code"
            " where b.parent_code = %s order by b.sr_no, b.name",
            (code,), as_dict=True)
        for edge in edges:
            if edge.get("quantity") is not None:
                edge["quantity"] = str(edge["quantity"])

        processes = [r["mes_process"] for r in frappe.db.sql(
            "select mes_process from " + ST + " where parent = %s"
            " order by step_no, name", (code,), as_dict=True)]

        cache[code] = (item, edges, processes)

    item, edges, processes = cache[code]
    return {
        "code": code,
        "description": item.get("item_description") or "",
        "type": item.get("item_type") or "",
        "size": item.get("size") or "",
        "material": item.get("material") or "",
        "processes": processes,
        "bom_numbers": sorted({normalize_text(e["bom_no"]) for e in edges
                               if normalize_text(e["bom_no"])}),
        "raw_materials": [e for e in edges if e.get("item_type") == "RAW_MATERIAL"],
    }


def fg_tree(parent_code, parent_bom, cache):
    """One FG BOM variant, including every direct MAKE SFG."""
    root = bom_item(parent_code, cache)
    children = []
    for edge in cache[parent_code][1]:
        if edge["make_buy"] != "A" or normalize_text(edge["bom_no"]) != parent_bom:
            continue
        code = normalize_text(edge["child_code"])
        if not code or code == parent_code:
            continue
        child = bom_item(code, cache)
        child.update(quantity=edge["quantity"], uom=edge["uom"], make_buy="A")
        children.append(child)
    root.update(bom_no=parent_bom, children=children)
    return root


def review_batch(token, **kwargs):
    """GET /api/job_card/review/batch/<token>. Read only."""
    token = normalize_text(token)
    if not token:
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "error": "Review token is required."}

    rows = frappe.db.sql(
        "select " + ", ".join(BATCH_FIELDS) + " from " + RV
        + " where review_token = %s order by creation, name",
        (token,), as_dict=True)

    if not rows:
        return {"success": True, "status": "REVIEW_BATCH_NOT_FOUND",
                "review_token": token, "record_count": 0, "records": []}

    bom_trees = {}
    cache = {}
    resolutions = {}

    for row in rows:
        # jc_review.js rejects any record whose id is not a positive
        # integer, so the integer legacy_id is the id, not the name.
        row["id"] = row["legacy_id"]
        if row.get("review_status") == "DUPLICATE":
            continue

        # PORT: so_mapping_master is not migrated, so there is no SO context.
        context_parent = ""

        key = (row.get("bom_no"), row.get("child_code"), context_parent)
        if key not in resolutions:
            resolutions[key] = review_parent_links_detailed(*key)
        pc, status, candidates, parent_links = resolutions[key]

        row["bom_parent_code"] = pc
        row["bom_parent_status"] = status
        row["bom_parent_candidates"] = candidates
        row["bom_root_keys"] = []

        for parent_code, parent_bom in parent_links:
            root_key = json.dumps([parent_code, parent_bom], ensure_ascii=False)
            row["bom_root_keys"].append(root_key)
            if root_key not in bom_trees:
                bom_trees[root_key] = fg_tree(parent_code, parent_bom, cache)

        if not parent_links:
            child_code = normalize_text(row.get("child_code"))
            root_key = json.dumps(
                ["UNRESOLVED", child_code, normalize_text(row.get("bom_no"))],
                ensure_ascii=False)
            row["bom_root_keys"].append(root_key)
            if root_key not in bom_trees:
                child = (bom_item(child_code, cache) if child_code
                         else {"code": "", "processes": [], "bom_numbers": []})
                bom_trees[root_key] = {"code": "", "bom_no": "",
                                       "unresolved": True, "children": [child]}

    for row in rows:
        for field in ("uploaded_processes", "master_processes"):
            value = row.get(field)
            if isinstance(value, str):
                try:
                    row[field] = json.loads(value)
                except ValueError:
                    row[field] = []
        for field in ("reviewed_at", "creation"):
            value = row.get(field)
            if value and hasattr(value, "strftime"):
                row[field] = value.strftime("%Y-%m-%d %H:%M:%S")
        row["created_at"] = row.pop("creation", None)

    return {
        "success": True,
        "status": "REVIEW_BATCH_FOUND",
        "review_token": token,
        "record_count": len(rows),
        "records": rows,
        "bom_trees": bom_trees,
    }


# ==========================================================================
# decision endpoints
# ==========================================================================
#
# Ported from the Flask server:
#   update_upload_review_processes      -> review_update()
#   recheck_upload_review               -> review_recheck()
#   create_review_item_in_process_master-> review_create_process_master()
#   update_process_master_from_review   -> review_update_process_master()
#
# The two Process Master writers go through the same guarded
# update_master_route() the Process Master screen uses, so the preserve_active
# rule still protects job cards that have already started.

def _actor():
    user = frappe.session.user
    return frappe.utils.get_fullname(user) or user or "System"


def _review_doc(review_id, for_update=False):
    suffix = " for update" if for_update else ""
    rows = frappe.db.sql(
        "select name, legacy_id, review_token, job_card_no, child_code,"
        " item_name, uploaded_processes, master_processes, review_status,"
        " is_resolved from " + RV + " where legacy_id = %s limit 1" + suffix,
        (review_id,), as_dict=True)
    return rows[0] if rows else None


def _as_list(value):
    if isinstance(value, str):
        try:
            return json.loads(value)
        except ValueError:
            return []
    return value or []


def _compare(uploaded, master):
    """Shared by recheck. Same ordering rules as the upload preview."""
    from mes.jc_upload import review_process_key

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

    if not master:
        return "PROCESS_ROUTE_NOT_FOUND", \
            "Item exists, but no Process Master route is configured."
    if uploaded_keys == master_keys:
        return "MATCH", "Uploaded process route matches Process Master."
    if missing:
        return "MISSING_PROCESS", "Uploaded route is missing approved processes."
    if extra:
        return "EXTRA_PROCESS", "Uploaded route contains extra processes."
    return "ORDER_MISMATCH", "Uploaded and Process Master process order differs."


def review_update(review_id, **kwargs):
    """POST /api/job_card/review/update/<id>. Edits the uploaded route only."""
    uploaded = kwargs.get("uploaded_processes")
    if not isinstance(uploaded, list):
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "status": "INVALID_PROCESSES",
                "error": "uploaded_processes must be a list."}

    uploaded = [normalize_text(p) for p in uploaded if normalize_text(p)]
    if not uploaded:
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "status": "INVALID_PROCESSES",
                "error": "At least one uploaded process is required."}

    if not _review_doc(review_id):
        frappe.local.response["http_status_code"] = 404
        return {"success": False, "status": "REVIEW_NOT_FOUND",
                "error": "Review record was not found."}

    frappe.db.sql(
        "update " + RV + " set uploaded_processes = %s, is_resolved = 0,"
        " review_decision = 'RECHECK_REQUIRED',"
        " review_remark = 'Uploaded process route was edited and requires recheck.',"
        " reviewed_by = %s, reviewed_at = %s where legacy_id = %s",
        (json.dumps(uploaded), _actor(), frappe.utils.now(), review_id))
    frappe.db.commit()

    return {"success": True, "review_id": review_id,
            "uploaded_processes": uploaded, "is_resolved": False,
            "message": "Uploaded processes updated. Recheck is required."}


def review_recheck(review_id, **kwargs):
    """POST /api/job_card/review/recheck/<id>. Recompare against Process Master."""
    from mes.jc_upload import item_exists, review_master_steps

    review = _review_doc(review_id)
    if not review:
        frappe.local.response["http_status_code"] = 404
        return {"success": False, "status": "REVIEW_NOT_FOUND",
                "error": "Review record was not found."}

    item_code = normalize_text(review.get("child_code"))
    uploaded = _as_list(review.get("uploaded_processes"))

    if not item_exists(item_code):
        status = "NEW_ITEM_REVIEW_REQUIRED"
        master = []
        message = "New item requires Process Master approval."
    else:
        master = list(review_master_steps(item_code))
        status, message = _compare(uploaded, master)

    is_resolved = 1 if status == "MATCH" else 0

    frappe.db.sql(
        "update " + RV + " set master_processes = %s, review_status = %s,"
        " is_resolved = %s, review_decision = %s, review_remark = %s,"
        " reviewed_by = %s, reviewed_at = %s where legacy_id = %s",
        (json.dumps(master), status, is_resolved,
         "APPROVED" if is_resolved else "RECHECK_REQUIRED", message,
         _actor(), frappe.utils.now(), review_id))
    frappe.db.commit()

    return {"success": True, "review_id": review_id, "status": status,
            "is_resolved": bool(is_resolved), "uploaded_processes": uploaded,
            "master_processes": master, "message": message}


def review_create_process_master(review_id, **kwargs):
    """POST /api/job_card/review/create_process_master/<id>.

    Creates a new item in Process Master and writes its route.
    """
    from mes.jc_upload import item_exists
    from mes.route_rules import RouteError, incoming_process_name
    from mes.route_sync import assert_safe_schema, update_master_route

    item_description = normalize_text(kwargs.get("item_description"))
    material = normalize_text(kwargs.get("material"))
    size = normalize_text(kwargs.get("size"))
    part_name = normalize_text(kwargs.get("part_name"))

    try:
        assert_safe_schema()

        review = _review_doc(review_id)
        if not review:
            frappe.local.response["http_status_code"] = 404
            return {"success": False, "status": "REVIEW_NOT_FOUND",
                    "error": "Review record was not found."}

        item_code = normalize_text(review.get("child_code"))
        if not item_code:
            frappe.local.response["http_status_code"] = 400
            return {"success": False, "status": "ITEM_CODE_REQUIRED",
                    "error": "Child item code is missing."}

        if not item_description:
            item_description = normalize_text(review.get("item_name"))
        if not item_description:
            frappe.local.response["http_status_code"] = 400
            return {"success": False, "status": "ITEM_DESCRIPTION_REQUIRED",
                    "error": "Item description is required."}

        uploaded = [normalize_text(p) for p
                    in _as_list(review.get("uploaded_processes"))
                    if normalize_text(p)]
        if not uploaded:
            frappe.local.response["http_status_code"] = 400
            return {"success": False, "status": "PROCESS_ROUTE_REQUIRED",
                    "error": "At least one reviewed process is required."}

        if item_exists(item_code):
            frappe.local.response["http_status_code"] = 409
            return {"success": False, "status": "ITEM_ALREADY_EXISTS",
                    "error": "This item already exists in Process Master. "
                             "Use the update option instead."}

        frappe.get_doc({
            "doctype": "MES Item",
            "item_code": item_code,
            "item_description": item_description,
            "item_type": "PART",
            "make_default": "A",
            "material": material or None,
            "size": size or None,
            "part_name": part_name or None,
        }).insert(ignore_permissions=True)

        uploaded = [incoming_process_name(p) for p in uploaded]
        update_master_route(
            item_code, uploaded, actor=_actor(),
            remark="Approved new item from JC review %s" % review_id,
            origin="JC_REVIEW_NEW_ITEM")
        # Existing BOM links stay authoritative. No parent is manufactured.

        frappe.db.sql(
            "update " + RV + " set master_processes = %s,"
            " review_status = 'MATCH', review_decision = 'APPROVED',"
            " review_remark = 'New item and reviewed process route created"
            " in Process Master.', is_resolved = 1, reviewed_by = %s,"
            " reviewed_at = %s where legacy_id = %s",
            (json.dumps(uploaded), _actor(), frappe.utils.now(), review_id))
        frappe.db.commit()

    except RouteError as exc:
        frappe.db.rollback()
        frappe.local.response["http_status_code"] = 409
        return {"success": False, "status": "ROUTE_SYNC_BLOCKED",
                "error": str(exc)}
    except Exception as exc:
        frappe.db.rollback()
        frappe.local.response["http_status_code"] = 500
        return {"success": False, "status": "ERROR", "error": str(exc)}

    return {"success": True, "status": "MATCH", "review_id": review_id,
            "item_code": item_code, "item_description": item_description,
            "processes": uploaded, "process_count": len(uploaded),
            "is_resolved": True,
            "message": "New item and reviewed process route were created "
                       "in Process Master."}


def review_update_process_master(review_id, **kwargs):
    """POST /api/job_card/review/update_process_master/<id>.

    Replaces the Process Master route with the reviewed uploaded route.

    Flask behaviour kept deliberately: this approves not only the clicked
    row but every unresolved row in the same batch with the same child code
    and an identical uploaded route.
    """
    from mes.jc_upload import item_exists
    from mes.route_rules import RouteError
    from mes.route_sync import sync_message, update_master_route

    submitted = kwargs.get("uploaded_processes")

    try:
        review = _review_doc(review_id, for_update=True)
        if not review:
            frappe.local.response["http_status_code"] = 404
            return {"success": False, "status": "REVIEW_NOT_FOUND",
                    "error": "Review record was not found."}

        item_code = normalize_text(review.get("child_code"))
        if not item_code:
            frappe.local.response["http_status_code"] = 400
            return {"success": False, "status": "ITEM_CODE_REQUIRED",
                    "error": "Child item code is missing."}

        if not item_exists(item_code):
            frappe.local.response["http_status_code"] = 404
            return {"success": False, "status": "ITEM_NOT_FOUND",
                    "error": "Child item does not exist in Process Master. "
                             "Create it as a new item first."}

        reviewed = (submitted if isinstance(submitted, list)
                    else _as_list(review.get("uploaded_processes")))
        reviewed = [normalize_text(p) for p in reviewed if normalize_text(p)]

        if not reviewed:
            frappe.local.response["http_status_code"] = 400
            return {"success": False, "status": "PROCESS_ROUTE_REQUIRED",
                    "error": "At least one reviewed process is required."}

        # CENTRAL_MASTER_UPDATE_SYNC_V1: the guarded writer, same as page 2.
        sync = update_master_route(
            item_code, reviewed, actor=_actor(),
            remark="Approved JC review route (review id %s)" % review_id,
            origin="JC_REVIEW")

        route_json = json.dumps(reviewed)
        remark = ("Process Master route updated from reviewed uploaded route.")

        # Every unresolved row in this batch with the same child and route.
        frappe.db.sql(
            "update " + RV + " set master_processes = %s,"
            " review_status = 'MATCH', review_decision = 'APPROVED',"
            " review_remark = %s, is_resolved = 1, reviewed_by = %s,"
            " reviewed_at = %s"
            " where child_code = %s and review_token = %s"
            "   and coalesce(is_resolved, 0) = 0 and uploaded_processes = %s",
            (route_json, remark, _actor(), frappe.utils.now(),
             item_code, review["review_token"], route_json))

        # And the clicked row, whatever its stored JSON formatting was.
        frappe.db.sql(
            "update " + RV + " set uploaded_processes = %s,"
            " master_processes = %s, review_status = 'MATCH',"
            " review_decision = 'APPROVED', review_remark = %s,"
            " is_resolved = 1, reviewed_by = %s, reviewed_at = %s"
            " where legacy_id = %s",
            (route_json, route_json, remark, _actor(),
             frappe.utils.now(), review_id))
        frappe.db.commit()

    except RouteError as exc:
        frappe.db.rollback()
        frappe.local.response["http_status_code"] = 409
        return {"success": False, "status": "ROUTE_SYNC_BLOCKED",
                "error": str(exc)}
    except Exception as exc:
        frappe.db.rollback()
        frappe.local.response["http_status_code"] = 500
        return {"success": False, "status": "ERROR", "error": str(exc)}

    return {"success": True, "status": "MATCH", "review_id": review_id,
            "item_code": item_code, "uploaded_processes": reviewed,
            "master_processes": reviewed, "is_resolved": True,
            "route_sync": sync, "message": sync_message(sync)}


@frappe.whitelist()
def backfill_review_ids():
    """Give existing review rows an integer legacy_id.

    Rows staged before the integer id fix have none, so the review screen
    silently drops them. Run once:

      bench --site <site> execute mes.jc_review.backfill_review_ids
    """
    meta = frappe.get_meta("MES Job Card Upload Review")
    if "legacy_id" not in {df.fieldname for df in meta.fields}:
        print("  FAIL  DocType has no legacy_id field. Add it as an Int,"
              " then run this again.")
        return False

    rows = frappe.db.sql(
        "select name from " + RV + " where coalesce(legacy_id, 0) = 0"
        " order by creation, name", as_dict=True)

    if not rows:
        print("  OK    nothing to backfill")
        return True

    next_id = (frappe.db.sql(
        "select coalesce(max(legacy_id), 0) from " + RV)[0][0] or 0) + 1

    for row in rows:
        frappe.db.sql("update " + RV + " set legacy_id = %s where name = %s",
                      (next_id, row["name"]))
        next_id += 1

    frappe.db.commit()
    print("  OK    backfilled %d rows, next id is %d" % (len(rows), next_id))
    return True
