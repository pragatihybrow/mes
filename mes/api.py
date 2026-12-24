"""Frappe port of the JMS Flask API.

Legacy JavaScript calls paths like /api/bom/stats. Frappe owns /api/, so the
browser-side bridge (jms/js/frappe_bridge.js) rewrites those calls to
/api/method/mes.api.jms?__path=/api/bom/stats and unwraps the response.

Table mapping from the Flask schema:
    bom_links      -> `tabMES BOM Link`   (id -> legacy_id)
    items          -> `tabMES Item`
    processes      -> `tabMES Process`    (name == process_name)
    item_processes -> `tabMES Item Process Route Step`
                      (ip.parent == item_code, ip.mes_process == process name)
"""

import json
import re

import frappe

BL = "`tabMES BOM Link`"
IT = "`tabMES Item`"
PR = "`tabMES Process`"
IP = "`tabMES Item Process Route Step`"
RT = "`tabMES Item Process Route`"
ST = "`tabMES Item Process Route Step`"
CL = "`tabMES Process Master Change Log`"

DOCTYPES = [
    "MES Process",
    "MES Item",
    "MES Item Process Route",
    "MES Item Process Route Step",
    "MES Job Card",
    "MES Job Card Item",
    "MES Job Card Process Day",
    "MES BOM Link",
]


# --------------------------------------------------------------------------
# bridge
# --------------------------------------------------------------------------

@frappe.whitelist(methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
def jms(__path=None, **kwargs):
    """Dispatch a legacy JMS path and HTTP method to its ported handler."""
    from mes.route_rules import RouteError

    path = (__path or "").rstrip("/")
    if not path and frappe.request is not None:
        # On PUT/POST a JSON body replaces form_dict, discarding query args,
        # so read __path straight off the query string.
        path = (frappe.request.args.get("__path") or "").rstrip("/")
    if not path:
        frappe.throw("__path is required")

    method = (frappe.request.method if frappe.request else "GET").upper()
    handler, params = _resolve(path, method)
    if handler is None:
        frappe.local.response["http_status_code"] = 404
        return {"success": False, "error": "Not ported yet: " + method + " " + path}

    kwargs.pop("cmd", None)
    kwargs.pop("__path", None)

    # A path parameter can also arrive in the request body. Drop the duplicate
    # so the call is not ambiguous.
    import inspect

    for param in list(inspect.signature(handler).parameters.values())[: len(params)]:
        kwargs.pop(param.name, None)

    try:
        return handler(*params, **kwargs)
    except RouteError as exc:
        # Matches Flask: a refused route change rolls back and returns 409.
        frappe.db.rollback()
        frappe.local.response["http_status_code"] = 409
        return {"success": False, "error": str(exc)}


def _resolve(path, method):
    for pattern, methods, handler in ROUTES:
        if method not in methods:
            continue
        m = re.fullmatch(pattern, path)
        if m:
            return handler, list(m.groups())
    return None, []


# --------------------------------------------------------------------------
# counts
# --------------------------------------------------------------------------

@frappe.whitelist()
def counts():
    return {dt: frappe.db.count(dt) for dt in DOCTYPES}


# --------------------------------------------------------------------------
# /api/bom/stats
# --------------------------------------------------------------------------

def bom_stats(**kwargs):
    total_items = frappe.db.sql("select count(*) from " + IT)[0][0]
    total_assemblies = frappe.db.sql(
        "select count(distinct parent_code) from " + BL + " where parent_code not in "
        "(select distinct child_code from " + BL + ")"
    )[0][0]
    total_processes = frappe.db.sql("select count(*) from " + PR)[0][0]
    return {
        "success": True,
        "total_items": total_items,
        "total_assemblies": total_assemblies,
        "total_processes": total_processes,
    }


# --------------------------------------------------------------------------
# /api/bom/processes
# --------------------------------------------------------------------------

def bom_processes(**kwargs):
    rows = frappe.db.sql(
        "select legacy_id as id, process_name from " + PR + " "
        "where lower(trim(process_name)) not in "
        "('cnc machining', 'cnc machining 2st side') order by process_name",
        as_dict=True,
    )
    return {"success": True, "processes": rows}


# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------

def _processes_for_items(item_codes):
    """{item_code: [{step_no, process_name}, ...]}"""
    if not item_codes:
        return {}
    ph = ",".join(["%s"] * len(item_codes))
    rows = frappe.db.sql(
        "select ip.parent as item_code, ip.step_no, ip.mes_process as process_name "
        "from " + IP + " ip where ip.parent in (" + ph + ") "
        "order by ip.parent, ip.step_no",
        tuple(item_codes),
        as_dict=True,
    )
    out = {}
    for r in rows:
        out.setdefault(r["item_code"], []).append(
            {"step_no": r["step_no"], "process_name": r["process_name"]}
        )
    return out


def _child_counts(item_codes):
    if not item_codes:
        return {}
    ph = ",".join(["%s"] * len(item_codes))
    rows = frappe.db.sql(
        "select parent_code, count(*) as cnt from " + BL + " "
        "where parent_code in (" + ph + ") group by parent_code",
        tuple(item_codes),
        as_dict=True,
    )
    return {r["parent_code"]: r["cnt"] for r in rows}


# --------------------------------------------------------------------------
# /api/bom/item/<item_code>
# --------------------------------------------------------------------------

def bom_item(item_code, **kwargs):
    rows = frappe.db.sql(
        "select item_code, item_description, item_type, make_default, material, "
        "size, part_name from " + IT + " where item_code = %s limit 1",
        (item_code,),
        as_dict=True,
    )
    if not rows:
        frappe.local.response["http_status_code"] = 404
        return {"success": False, "error": "Item not found"}

    item = rows[0]
    item["processes"] = _processes_for_items([item_code]).get(item_code, [])
    item["child_count"] = _child_counts([item_code]).get(item_code, 0)
    item["parents"] = frappe.db.sql(
        "select i.item_code, i.item_description, bl.sr_no, bl.make_buy, "
        "bl.quantity, bl.uom from " + BL + " bl "
        "join " + IT + " i on i.item_code = bl.parent_code "
        "where bl.child_code = %s order by i.item_code",
        (item_code,),
        as_dict=True,
    )
    return {"success": True, "item": item}


# --------------------------------------------------------------------------
# /api/bom/bom_tree_nested
# --------------------------------------------------------------------------

REQUIRED_PROCESSES = [
    "Drawing", "Raw Material", "Cutting", "Quality Check", "Assembly", "Store",
]


def bom_tree_nested(**kwargs):
    g = kwargs.get
    page = int(g("page") or 1)
    per_page = int(g("per_page") or 50)
    offset = (page - 1) * per_page

    q = (g("q") or "").strip()
    bom_level = (g("bom_level") or "top").strip()
    make_buy = (g("make_buy") or "").strip()
    process_status = (g("process_status") or "").strip()
    raw_material = (g("raw_material") or "").strip()
    item_type = (g("item_type") or "").strip()
    process_name = (g("process_name") or "").strip()
    material = (g("material") or "").strip()
    size = (g("size") or "").strip()
    updated = (g("updated") or "").strip()

    legacy_make = g("make")
    legacy_process = g("process")
    if not make_buy and legacy_make in ("A", "I"):
        make_buy = legacy_make
    if not process_status and legacy_process == "yes":
        process_status = "has_process"
    elif not process_status and legacy_process == "no":
        process_status = "no_process"

    where = ["bl.bom_no is not null", "bl.bom_no != ''"]
    params = []

    if bom_level in ("", "top", "all"):
        if bom_level != "all":
            where.append(
                "bl.parent_code not in (select distinct child_code from " + BL +
                " where child_code is not null and child_code != '')"
            )
    elif bom_level == "child":
        where.append(
            "bl.parent_code in (select distinct child_code from " + BL +
            " where child_code is not null and child_code != '')"
        )
    elif bom_level == "raw":
        where.append(
            "bl.child_code not in (select distinct parent_code from " + BL +
            " where parent_code is not null and parent_code != '')"
        )

    if q:
        if re.match(r"^B\d+$", q, re.IGNORECASE):
            where.append("bl.bom_no = %s")
            params.append(q.upper())
        else:
            where.append(
                "(bl.parent_code like %s or bl.child_code like %s "
                "or pi.item_description like %s or ci.item_description like %s)"
            )
            like = "%" + q + "%"
            params.extend([like, like, like, like])

    if make_buy in ("A", "I"):
        where.append("bl.make_buy = %s")
        params.append(make_buy)

    if process_status == "has_process":
        where.append("exists (select 1 from " + IP + " ip where ip.parent = bl.child_code)")
    elif process_status == "no_process":
        where.append("not exists (select 1 from " + IP + " ip where ip.parent = bl.child_code)")
    elif process_status == "incomplete_process":
        where.append("exists (select 1 from " + IP + " ip where ip.parent = bl.child_code)")
        missing = []
        for required in REQUIRED_PROCESSES:
            missing.append(
                "not exists (select 1 from " + IP + " ip_req where "
                "ip_req.parent = bl.child_code and "
                "lower(trim(ip_req.mes_process)) = lower(trim(%s)))"
            )
            params.append(required)
        where.append("(" + " or ".join(missing) + ")")

    if raw_material == "has_raw_material":
        where.append(
            "bl.make_buy = 'A' and exists (select 1 from " + BL +
            " raw_bl where raw_bl.parent_code = bl.child_code)"
        )
    elif raw_material == "no_raw_material":
        where.append(
            "bl.make_buy = 'A' and not exists (select 1 from " + BL +
            " raw_bl where raw_bl.parent_code = bl.child_code)"
        )
    elif raw_material == "multiple_raw_material":
        where.append(
            "bl.make_buy = 'A' and (select count(*) from " + BL +
            " raw_bl where raw_bl.parent_code = bl.child_code) >= 2"
        )
    elif raw_material == "cutting_missing":
        where.append(
            "bl.make_buy = 'A' and exists (select 1 from " + BL +
            " raw_bl where raw_bl.parent_code = bl.child_code and "
            "(raw_bl.cutting_size is null or trim(raw_bl.cutting_size) = ''))"
        )

    if item_type in ("ASSEMBLY", "PART", "RAW_MATERIAL"):
        where.append("(ci.item_type = %s or pi.item_type = %s)")
        params.extend([item_type, item_type])

    if process_name:
        where.append(
            "exists (select 1 from " + IP + " ip_proc where "
            "ip_proc.parent = bl.child_code and ip_proc.mes_process = %s)"
        )
        params.append(process_name)

    if material:
        like = "%" + material + "%"
        where.append(
            "(pi.material like %s or ci.material like %s or exists ("
            "select 1 from " + BL + " raw_bl left join " + IT +
            " raw_i on raw_i.item_code = raw_bl.child_code "
            "where raw_bl.parent_code = bl.child_code and "
            "(raw_i.material like %s or raw_i.item_description like %s)))"
        )
        params.extend([like, like, like, like])

    if size:
        like = "%" + size + "%"
        where.append(
            "(pi.size like %s or ci.size like %s or exists ("
            "select 1 from " + BL + " raw_bl left join " + IT +
            " raw_i on raw_i.item_code = raw_bl.child_code "
            "where raw_bl.parent_code = bl.child_code and raw_i.size like %s))"
        )
        params.extend([like, like, like])

    # The original filtered on items.updated_at / created_at. After migration
    # those map to Frappe's modified / creation, which record the import time.
    if updated == "today":
        where.append("(date(pi.modified) = curdate() or date(ci.modified) = curdate())")
    elif updated == "week":
        where.append(
            "(pi.modified >= date_sub(curdate(), interval 7 day) "
            "or ci.modified >= date_sub(curdate(), interval 7 day))"
        )
    elif updated == "month":
        where.append(
            "(pi.modified >= date_sub(curdate(), interval 30 day) "
            "or ci.modified >= date_sub(curdate(), interval 30 day))"
        )
    elif updated == "never":
        where.append(
            "(pi.modified is null or ci.modified is null "
            "or pi.modified = pi.creation or ci.modified = ci.creation)"
        )

    where_sql = "where " + " and ".join(where)
    joins = (
        "from " + BL + " bl "
        "left join " + IT + " pi on pi.item_code = bl.parent_code "
        "left join " + IT + " ci on ci.item_code = bl.child_code "
    )

    total = frappe.db.sql(
        "select count(distinct bl.bom_no) " + joins + where_sql, tuple(params)
    )[0][0]

    bom_rows = frappe.db.sql(
        "select distinct bl.bom_no " + joins + where_sql +
        " order by bl.bom_no asc limit %s offset %s",
        tuple(params) + (per_page, offset),
        as_dict=True,
    )
    bom_nos = [r["bom_no"] for r in bom_rows]

    empty = {"success": True, "total": total, "page": page,
             "per_page": per_page, "data": []}
    if not bom_nos:
        return empty

    ph = ",".join(["%s"] * len(bom_nos))
    root_rows = frappe.db.sql(
        "select distinct bl.bom_no as root_bom_no, bl.parent_code, "
        "pi.item_description as parent_desc, pi.size as parent_size, "
        "pi.material as parent_material, pi.part_name as parent_part, "
        "pi.item_type as parent_type "
        "from " + BL + " bl left join " + IT + " pi on pi.item_code = bl.parent_code "
        "where bl.bom_no in (" + ph + ") order by bl.bom_no asc",
        tuple(bom_nos),
        as_dict=True,
    )

    root_meta = {}
    for r in root_rows:
        pc = r.get("parent_code")
        if not pc or pc in root_meta:
            continue
        root_meta[pc] = {
            "bom_no": r.get("root_bom_no") or "",
            "parent_code": pc,
            "parent_desc": r.get("parent_desc") or "",
            "parent_size": r.get("parent_size") or "",
            "parent_material": r.get("parent_material") or "",
            "parent_part": r.get("parent_part") or "",
            "parent_type": r.get("parent_type") or "",
        }

    root_codes = list(root_meta.keys())
    if not root_codes:
        return empty

    child_cols = (
        "bl.legacy_id as link_id, bl.bom_no as child_bom_no, bl.parent_code, "
        "bl.child_code, bl.make_buy, bl.quantity, bl.uom, bl.cutting_size, "
        "bl.is_alternate, ci.item_description as child_desc, ci.size as child_size, "
        "ci.material as child_material, ci.part_name as child_part, "
        "ci.item_type as child_type "
    )
    order = (
        " order by bl.parent_code asc, "
        "case when bl.make_buy = 'I' then 0 else 1 end, "
        "coalesce(bl.sr_no, 999999), bl.legacy_id, bl.child_code"
    )

    pph = ",".join(["%s"] * len(root_codes))
    direct_rows = frappe.db.sql(
        "select " + child_cols + "from " + BL + " bl "
        "left join " + IT + " ci on ci.item_code = bl.child_code "
        "where bl.parent_code in (" + pph + ")" + order,
        tuple(root_codes),
        as_dict=True,
    )

    make_codes = [r["child_code"] for r in direct_rows
                  if r.get("make_buy") == "A" and r.get("child_code")]
    process_map = _processes_for_items(make_codes)

    raw_map = {}
    if make_codes:
        mph = ",".join(["%s"] * len(make_codes))
        for r in frappe.db.sql(
            "select " + child_cols.replace("bl.bom_no as child_bom_no", "bl.bom_no") +
            "from " + BL + " bl left join " + IT + " ci on ci.item_code = bl.child_code "
            "where bl.parent_code in (" + mph + ")" + order,
            tuple(make_codes),
            as_dict=True,
        ):
            raw_map.setdefault(r.get("parent_code"), []).append({
                "link_id": r.get("link_id"),
                "bom_no": r.get("bom_no") or "",
                "child_code": r.get("child_code") or "",
                "child_desc": r.get("child_desc") or "",
                "child_size": r.get("child_size") or "",
                "child_material": r.get("child_material") or "",
                "child_part": r.get("child_part") or "",
                "child_type": r.get("child_type") or "",
                "make_buy": r.get("make_buy") or "",
                "quantity": str(r.get("quantity") or "1"),
                "uom": r.get("uom") or "Nos.",
                "cutting_size": r.get("cutting_size") or "",
                "is_alternate": int(r.get("is_alternate") or 0),
            })

    tree = {}
    order_keys = []
    for pc, meta in root_meta.items():
        key = meta.get("bom_no") or pc
        if key not in tree:
            order_keys.append(key)
        tree[key] = {
            "bom_no": meta.get("bom_no") or "",
            "parent_code": pc,
            "parent_desc": meta.get("parent_desc") or "",
            "parent_size": meta.get("parent_size") or "",
            "parent_material": meta.get("parent_material") or "",
            "parent_part": meta.get("parent_part") or "",
            "parent_type": meta.get("parent_type") or "",
            "buy_items": [],
            "make_items": [],
        }

    for r in direct_rows:
        pc = r.get("parent_code") or ""
        meta = root_meta.get(pc)
        if not meta:
            continue
        if make_buy in ("A", "I") and r.get("make_buy") != make_buy:
            continue

        key = meta.get("bom_no") or pc
        child_bom_no = r.get("child_bom_no") or ""
        child = {
            "link_id": r.get("link_id"),
            "bom_no": child_bom_no,
            "child_code": r.get("child_code") or "",
            "child_desc": r.get("child_desc") or "",
            "child_size": r.get("child_size") or "",
            "child_material": r.get("child_material") or "",
            "child_part": r.get("child_part") or "",
            "child_type": r.get("child_type") or "",
            "make_buy": r.get("make_buy") or "",
            "quantity": str(r.get("quantity") or "1"),
            "uom": r.get("uom") or "Nos.",
            "cutting_size": r.get("cutting_size") or "",
        }

        if r.get("make_buy") == "A":
            raws = raw_map.get(r.get("child_code"), [])
            if raws:
                child["bom_no"] = raws[0].get("bom_no") or child_bom_no
            child["processes"] = process_map.get(r.get("child_code"), [])
            raw_bom_no = ""
            for raw in raws:
                if raw.get("bom_no"):
                    raw_bom_no = raw.get("bom_no")
                    break
            if raw_bom_no:
                child["bom_no"] = raw_bom_no
            elif child_bom_no:
                child["bom_no"] = child_bom_no
            child["raw_materials"] = raws
            child["raw_material_title"] = (
                "RAW MATERIAL OPTIONS" if len(raws) > 1
                else "RAW MATERIAL" if len(raws) == 1
                else "NO RAW MATERIAL FOUND"
            )
            tree[key]["make_items"].append(child)
        else:
            tree[key]["buy_items"].append(child)

    return {
        "success": True,
        "total": total,
        "page": page,
        "per_page": per_page,
        "data": [tree[k] for k in order_keys],
    }


# --------------------------------------------------------------------------
# /api/bom/process_flow/<bom_no>
# --------------------------------------------------------------------------

def bom_process_flow(bom_no, **kwargs):
    bom_no = (bom_no or "").strip().upper()
    if not bom_no:
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "error": "BOM No is required"}

    rows = frappe.db.sql(
        "with recursive bom_tree as ("
        " select bl.bom_no, bl.parent_code, pi.item_description as parent_description,"
        " bl.child_code, ci.item_description as child_description, bl.make_buy,"
        " bl.quantity, bl.uom, bl.cutting_size, 1 as level_no,"
        " cast(concat(bl.parent_code, ' > ', bl.child_code) as char(2000)) as path_text"
        " from " + BL + " bl"
        " left join " + IT + " pi on pi.item_code = bl.parent_code"
        " left join " + IT + " ci on ci.item_code = bl.child_code"
        " where bl.bom_no = %s"
        " union all"
        " select bl2.bom_no, bl2.parent_code, pi2.item_description,"
        " bl2.child_code, ci2.item_description, bl2.make_buy,"
        " bl2.quantity, bl2.uom, bl2.cutting_size, bt.level_no + 1,"
        " cast(concat(bt.path_text, ' > ', bl2.child_code) as char(2000))"
        " from bom_tree bt"
        " join " + BL + " bl2 on bl2.parent_code = bt.child_code"
        " left join " + IT + " pi2 on pi2.item_code = bl2.parent_code"
        " left join " + IT + " ci2 on ci2.item_code = bl2.child_code"
        " where bt.level_no < 10"
        ") select * from bom_tree order by level_no desc, child_code",
        (bom_no,),
        as_dict=True,
    )

    make_codes = []
    for r in rows:
        if r.get("make_buy") == "A" and r.get("child_code") not in make_codes:
            make_codes.append(r.get("child_code"))

    process_map = _processes_for_items(make_codes)

    flow = []
    for r in rows:
        if r.get("make_buy") != "A":
            continue
        code = r.get("child_code")
        flow.append({
            "level_no": r.get("level_no"),
            "parent_code": r.get("parent_code"),
            "child_code": code,
            "child_description": r.get("child_description") or "",
            "path_text": r.get("path_text") or "",
            "quantity": str(r.get("quantity") or "1"),
            "uom": r.get("uom") or "Nos.",
            "cutting_size": r.get("cutting_size") or "",
            "processes": process_map.get(code, []),
        })

    return {"success": True, "bom_no": bom_no, "rows": rows, "flow": flow}


# --------------------------------------------------------------------------
# write endpoints, ported from the server's central path
# --------------------------------------------------------------------------

def _actor():
    user = frappe.session.user
    return frappe.utils.get_fullname(user) or user or "System"


def _item_snapshot(item_code):
    """Item fields plus ordered routing, for the audit log."""
    rows = frappe.db.sql(
        "select item_code, item_description, item_type, make_default, material, "
        "size, part_name from " + IT + " where item_code = %s limit 1",
        (item_code,),
        as_dict=True,
    )
    if not rows:
        return None
    item = rows[0]
    item["processes"] = _processes_for_items([item_code]).get(item_code, [])
    item["child_count"] = _child_counts([item_code]).get(item_code, 0)
    return item


def _fail(message, status=400):
    frappe.local.response["http_status_code"] = status
    return {"success": False, "error": message}


def bom_item_create(**kwargs):
    """POST /api/bom/item"""
    from mes.route_sync import assert_safe_schema, update_master_route

    item_code = (kwargs.get("item_code") or "").strip()
    if not item_code:
        return _fail("Item code is required")

    assert_safe_schema()

    if frappe.db.sql("select item_code from " + IT + " where item_code = %s for update",
                     (item_code,)):
        return _fail("Item '" + item_code + "' already exists")

    frappe.get_doc({
        "doctype": "MES Item",
        "item_code": item_code,
        "item_description": kwargs.get("item_description") or None,
        "item_type": kwargs.get("item_type") or "PART",
        "make_default": kwargs.get("make_default") or None,
        "material": kwargs.get("material") or None,
        "size": kwargs.get("size") or None,
        "part_name": kwargs.get("part_name") or None,
    }).insert(ignore_permissions=True)

    processes = _as_list(kwargs.get("processes"))
    sync = None
    if processes:
        sync = update_master_route(
            item_code, processes, actor=_actor(),
            remark="New Process Master item", origin="NEW_ITEM",
        )

    return {"success": True, "message": "Item '" + item_code + "' created!", "route_sync": sync}


def bom_item_update(item_code, **kwargs):
    """PUT /api/bom/item/<item_code>, central path."""
    from mes.route_sync import assert_safe_schema, update_master_route, sync_message

    change_remark = (kwargs.get("change_remark") or "").strip()
    if not change_remark:
        return _fail("Remark / reason for change is required.")

    oee_job_card_no = str(kwargs.get("oee_job_card_no") or "").strip()

    assert_safe_schema()

    frappe.db.sql("select item_code from " + IT + " where item_code = %s for update",
                  (item_code,))
    old_data = _item_snapshot(item_code)
    if not old_data:
        return _fail("Item not found", 404)

    frappe.db.sql(
        "update " + IT + " set item_description = %s, item_type = %s, make_default = %s, "
        "material = %s, size = %s, part_name = %s, modified = %s, modified_by = %s "
        "where item_code = %s",
        (
            kwargs.get("item_description") or None,
            kwargs.get("item_type") or "PART",
            kwargs.get("make_default") or None,
            kwargs.get("material") or None,
            kwargs.get("size") or None,
            kwargs.get("part_name") or None,
            frappe.utils.now(),
            frappe.session.user,
            item_code,
        ),
    )

    sync = {"synced": [], "legacy_deferred": [], "active_preserved": [],
            "completed_preserved": [], "matching": [], "removed": 0, "added": 0}
    if "processes" in kwargs:
        sync = update_master_route(
            item_code, _as_list(kwargs.get("processes")),
            actor=_actor(), remark=change_remark, origin="PROCESS_MASTER",
            oee_context=bool(oee_job_card_no),
        )

    new_data = _item_snapshot(item_code)

    # PM-66: one UPDATE_ITEM row on every save, whether or not the route changed.
    frappe.get_doc({
        "doctype": "MES Process Master Change Log",
        "item_code": item_code,
        "action_type": "UPDATE_ITEM",
        "changed_at": frappe.utils.now(),
        "changed_by": _actor(),
        "change_remark": change_remark,
        "old_data": json.dumps(old_data, default=str),
        "new_data": json.dumps(new_data, default=str),
    }).insert(ignore_permissions=True)

    return {
        "success": True,
        "message": sync_message(sync),
        "route_sync": sync,
        "existing_job_card_process_rows_removed": sync["removed"],
    }


def bom_item_delete(item_code, **kwargs):
    """DELETE /api/bom/item/<item_code>.

    MySQL relied on ON DELETE CASCADE for bom_links and item_processes.
    Frappe has no cascade, so the dependents are removed explicitly.
    """
    if not frappe.db.exists("MES Item", item_code):
        return _fail("Item not found", 404)

    frappe.db.sql("delete from " + ST + " where parent = %s", (item_code,))
    frappe.db.sql("delete from " + RT + " where name = %s", (item_code,))
    frappe.db.sql("delete from " + BL + " where parent_code = %s or child_code = %s",
                  (item_code, item_code))
    frappe.db.sql("delete from " + IT + " where item_code = %s", (item_code,))

    return {"success": True, "message": "Item '" + item_code + "' deleted!"}


def bom_item_changes(item_code, **kwargs):
    """GET /api/bom/item/<item_code>/changes"""
    rows = frappe.db.sql(
        "select changed_at, changed_by, change_remark, action_type, old_data, new_data "
        "from " + CL + " where item_code = %s order by changed_at desc, name desc limit 20",
        (item_code,),
        as_dict=True,
    )
    for row in rows:
        if row.get("changed_at"):
            row["changed_at"] = frappe.utils.format_datetime(
                row["changed_at"], "yyyy-MM-dd HH:mm:ss"
            )
        row["old_data"] = _parse_json(row.get("old_data"))
        row["new_data"] = _parse_json(row.get("new_data"))
    return {"success": True, "changes": rows}


# --------------------------------------------------------------------------
# BOM link CRUD
# --------------------------------------------------------------------------

def _next_link_id():
    """New links get a legacy_id above every imported one.

    The frontend identifies a link by the integer `link_id` the read endpoints
    return, which is `legacy_id`. Keeping that contract means allocating one
    here rather than exposing Frappe's hash name.
    """
    row = frappe.db.sql("select coalesce(max(legacy_id), 0) + 1 from " + BL)
    return int(row[0][0] or 1)


def bom_link_create(**kwargs):
    """POST /api/bom/link"""
    parent = (kwargs.get("parent_code") or "").strip()
    child = (kwargs.get("child_code") or "").strip()
    if not parent or not child:
        return _fail("Parent and child codes are required")
    if parent == child:
        return _fail("Item cannot be its own child")

    found = {
        r[0] for r in frappe.db.sql(
            "select item_code from " + IT + " where item_code in (%s, %s)", (parent, child)
        )
    }
    if parent not in found:
        return _fail("Parent '" + parent + "' not found", 404)
    if child not in found:
        return _fail("Child '" + child + "' not found", 404)

    circular = frappe.db.sql(
        "with recursive ancestors as ("
        " select parent_code as ancestor from " + BL + " where child_code = %s"
        " union"
        " select bl.parent_code from ancestors a join " + BL +
        " bl on bl.child_code = a.ancestor"
        ") select 1 from ancestors where ancestor = %s limit 1",
        (parent, child),
    )
    if circular:
        return _fail("Cannot add: this would create a circular reference")

    if frappe.db.sql(
        "select name from " + BL + " where parent_code = %s and child_code = %s",
        (parent, child),
    ):
        return _fail("This link already exists")

    next_sr = frappe.db.sql(
        "select coalesce(max(sr_no), 0) + 1 from " + BL + " where parent_code = %s",
        (parent,),
    )[0][0]

    link_id = _next_link_id()
    frappe.get_doc({
        "doctype": "MES BOM Link",
        "parent_code": parent,
        "child_code": child,
        "sr_no": next_sr,
        "make_buy": kwargs.get("make_buy") or None,
        "quantity": kwargs.get("quantity") or 1,
        "uom": kwargs.get("uom") or "NOS",
        "legacy_id": link_id,
    }).insert(ignore_permissions=True)

    return {"success": True, "message": "BOM link added!", "link_id": link_id}


def bom_link_update(link_id, **kwargs):
    """PUT /api/bom/link/<link_id>"""
    name = frappe.db.get_value("MES BOM Link", {"legacy_id": int(link_id)}, "name")
    if not name:
        return _fail("Link not found", 404)

    frappe.db.sql(
        "update " + BL + " set sr_no = %s, make_buy = %s, quantity = %s, uom = %s, "
        "modified = %s, modified_by = %s where name = %s",
        (
            kwargs.get("sr_no"),
            kwargs.get("make_buy") or None,
            kwargs.get("quantity") or 1,
            kwargs.get("uom") or "NOS",
            frappe.utils.now(),
            frappe.session.user,
            name,
        ),
    )
    return {"success": True, "message": "BOM link updated!"}


def bom_link_delete(link_id, **kwargs):
    """DELETE /api/bom/link/<link_id>"""
    name = frappe.db.get_value("MES BOM Link", {"legacy_id": int(link_id)}, "name")
    if not name:
        return _fail("Link not found", 404)
    frappe.db.sql("delete from " + BL + " where name = %s", (name,))
    return {"success": True, "message": "BOM link removed!"}


# --------------------------------------------------------------------------
# small helpers
# --------------------------------------------------------------------------

def _as_list(value):
    if value is None:
        return []
    if isinstance(value, (list, tuple)):
        return list(value)
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
        except (TypeError, ValueError):
            return [value]
        return parsed if isinstance(parsed, list) else [parsed]
    return [value]


def _parse_json(value):
    if value is None or isinstance(value, (dict, list)):
        return value
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return value


def _review_update(review_id, **kwargs):
    from mes.jc_review import review_update

    return review_update(review_id, **kwargs)


def _review_update_process_master(review_id, **kwargs):
    from mes.jc_review import review_update_process_master

    return review_update_process_master(review_id, **kwargs)


def _review_create_process_master(review_id, **kwargs):
    from mes.jc_review import review_create_process_master

    return review_create_process_master(review_id, **kwargs)


def _review_recheck(review_id, **kwargs):
    from mes.jc_review import review_recheck

    return review_recheck(review_id, **kwargs)


def _review_batch(token, **kwargs):
    from mes.jc_review import review_batch

    return review_batch(token, **kwargs)


def _dv_job_cards(**kwargs):
    from mes.data_view import job_cards

    return job_cards(**kwargs)


def _dv_filter_options(**kwargs):
    from mes.data_view import filter_options

    return filter_options(**kwargs)


def _upload_confirm(**kwargs):
    from mes.jc_confirm import upload_confirm

    return upload_confirm(**kwargs)


def _upload_preview(**kwargs):
    from mes.jc_upload import upload_preview

    return upload_preview(**kwargs)


def _review_compare(**kwargs):
    from mes.pdf_upload import review_compare

    return review_compare(**kwargs)


# --------------------------------------------------------------------------
# route table: (pattern, allowed methods, handler)
# --------------------------------------------------------------------------

def _shop_tool_list(**kwargs):
    from mes.shop_master import tool_list

    return tool_list(**kwargs)


def _shop_create_tool(**kwargs):
    from mes.shop_master import create_tool

    return create_tool(**kwargs)


def _shop_save_step_tools(item_code, **kwargs):
    from mes.shop_master import save_step_tools

    return save_step_tools(item_code, **kwargs)


def _shop_machine_list(**kwargs):
    from mes.shop_master import machine_list

    return machine_list(**kwargs)


def _shop_save_step_machines(item_code, **kwargs):
    from mes.shop_master import save_step_machines

    return save_step_machines(item_code, **kwargs)


def _shop_step_times(item_code, **kwargs):
    from mes.shop_master import step_times

    return step_times(item_code, **kwargs)


def _shop_save_step_times(item_code, **kwargs):
    from mes.shop_master import save_step_times

    return save_step_times(item_code, **kwargs)


ROUTES = [
    (r"/api/cutting/job_cards", ("GET",), lambda *x, **k: _cut_job_cards(*x, **k)),
    (r"/api/cutting/batches", ("GET",), lambda *x, **k: _cut_batches(*x, **k)),
    (r"/api/cutting/batch", ("POST",), lambda *x, **k: _cut_create(*x, **k)),
    (r"/api/cutting/batch/([^/]+)/add", ("POST",), lambda *x, **k: _cut_add(*x, **k)),
    (r"/api/cutting/batch/([^/]+)/print", ("POST",), lambda *x, **k: _cut_printed(*x, **k)),
    (r"/api/cutting/batch/([^/]+)", ("GET",), lambda *x, **k: _cut_detail(*x, **k)),
    (r"/api/wo/list", ("GET",), lambda *x, **k: _wo_list(*x, **k)),
    (r"/api/wo/detail/(.+)", ("GET",), lambda *x, **k: _wo_detail(*x, **k)),
    (r"/api/bom/stats", ("GET",), bom_stats),
    (r"/api/bom/processes", ("GET",), bom_processes),
    (r"/api/bom/bom_tree_nested", ("GET",), bom_tree_nested),
    (r"/api/bom/process_flow/(.+)", ("GET",), bom_process_flow),
    (r"/api/bom/item/([^/]+)/changes", ("GET",), bom_item_changes),
    (r"/api/bom/item", ("POST",), bom_item_create),
    (r"/api/bom/item/(.+)", ("GET",), bom_item),
    (r"/api/bom/item/(.+)", ("PUT", "PATCH"), bom_item_update),
    (r"/api/bom/item/(.+)", ("DELETE",), bom_item_delete),
    (r"/api/bom/link", ("POST",), bom_link_create),
    (r"/api/bom/link/(\d+)", ("PUT", "PATCH"), bom_link_update),
    (r"/api/bom/link/(\d+)", ("DELETE",), bom_link_delete),
    (r"/api/job_card/review/compare", ("POST",), _review_compare),
    (r"/api/job_card/upload_preview", ("POST",), _upload_preview),
    (r"/api/job_card/upload_confirm", ("POST",), _upload_confirm),
    (r"/api/data/job_cards/filter_options", ("GET",), _dv_filter_options),
    (r"/api/data/job_cards", ("GET",), _dv_job_cards),
    (r"/api/shop/step_times/([^/]+)", ("GET",), _shop_step_times),
    (r"/api/shop/step_times/([^/]+)", ("POST",), _shop_save_step_times),
    (r"/api/shop/machines", ("GET",), _shop_machine_list),
    (r"/api/shop/step_machines/([^/]+)", ("POST",), _shop_save_step_machines),
    (r"/api/shop/tools", ("GET",), _shop_tool_list),
    (r"/api/shop/tool", ("POST",), _shop_create_tool),
    (r"/api/shop/step_tools/([^/]+)", ("POST",), _shop_save_step_tools),
    (r"/api/job_card/review/batch/([^/]+)", ("GET",), _review_batch),
    (r"/api/job_card/review/recheck/([^/]+)", ("POST",), _review_recheck),
    (r"/api/job_card/review/create_process_master/([^/]+)", ("POST",), _review_create_process_master),
    (r"/api/job_card/review/update_process_master/([^/]+)", ("POST",), _review_update_process_master),
    (r"/api/job_card/review/update/([^/]+)", ("POST",), _review_update),
]


def _wo_list(**kwargs):
    from mes.work_order_view import wo_list

    return wo_list(**kwargs)


def _wo_detail(name, **kwargs):
    from mes.work_order_view import wo_detail

    return wo_detail(name, **kwargs)


def _cut_job_cards(**kwargs):
    from mes.cutting_plan import job_cards

    return job_cards(**kwargs)


def _cut_batches(**kwargs):
    from mes.cutting_plan import batches

    return batches(**kwargs)


def _cut_create(**kwargs):
    from mes.cutting_plan import create_batch

    return create_batch(**kwargs)


def _cut_add(name, **kwargs):
    from mes.cutting_plan import add_to_batch

    return add_to_batch(name, **kwargs)


def _cut_detail(name, **kwargs):
    from mes.cutting_plan import batch_detail

    return batch_detail(name, **kwargs)


def _cut_printed(name, **kwargs):
    from mes.cutting_plan import mark_printed

    return mark_printed(name, **kwargs)
