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

import re

import frappe

BL = "`tabMES BOM Link`"
IT = "`tabMES Item`"
PR = "`tabMES Process`"
IP = "`tabMES Item Process Route Step`"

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

@frappe.whitelist()
def jms(__path=None, **kwargs):
    """Dispatch a legacy JMS path to its ported handler."""
    path = (__path or "").rstrip("/")
    if not path:
        frappe.throw("__path is required")

    handler, params = _resolve(path)
    if handler is None:
        frappe.local.response["http_status_code"] = 404
        return {"success": False, "error": "Not ported yet: " + path}

    return handler(*params, **kwargs)


def _resolve(path):
    for pattern, handler in ROUTES:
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
# route table
# --------------------------------------------------------------------------

ROUTES = [
    (r"/api/bom/stats", bom_stats),
    (r"/api/bom/processes", bom_processes),
    (r"/api/bom/bom_tree_nested", bom_tree_nested),
    (r"/api/bom/process_flow/(.+)", bom_process_flow),
    (r"/api/bom/item/(.+)", bom_item),
]
