"""Cutting plan: pick job cards, give them to a batch, print, track.

    GET  /api/cutting/job_cards            rows ready for cutting
    GET  /api/cutting/batches              recent batches
    POST /api/cutting/batch                create a batch from rows
    POST /api/cutting/batch/<name>/add     add rows to an open batch
    GET  /api/cutting/batch/<name>         one batch, for the print sheet
    POST /api/cutting/batch/<name>/print   mark it printed

A batch is named for the user as material plus the date, "EN9 - 22 Dec".
Cut size sits on the line, so one batch may hold more than one bar size.
Given quantity is tracked per job card row against its job card quantity;
a cancelled batch does not count.
"""

import frappe

from mes.item_master import ITEMS

WO = "`tabWork Order`"
MI = ITEMS
JC = "`tabMES Job Card`"
JCI = "`tabMES Job Card Item`"
CB = "`tabMES Cutting Batch`"
CBL = "`tabMES Cutting Batch Line`"


def _given_by_row():
    """How much each job card row has already been given to cutting."""
    rows = frappe.db.sql(
        "select l.source_row, sum(coalesce(l.qty, 0)) as given"
        " from " + CBL + " l join " + CB + " b on b.name = l.parent"
        " where coalesce(b.status, '') != 'Cancelled'"
        " group by l.source_row", as_dict=True)
    return {r["source_row"]: int(r["given"] or 0) for r in rows}


def _work_order_rows():
    """Open ERPNext Work Orders, with material and cut size from the master.

    A Work Order is the job card in the ERPNext world. Its source_row is
    the Work Order name, so what has been given to cutting is tracked
    per Work Order exactly as it is per uploaded job card row.
    """
    return frappe.db.sql(
        "select w.name as source_row, w.name as job_card_no,"
        " w.production_item as item_code,"
        " coalesce(mi.part_name, '') as part,"
        " coalesce(mi.material, '') as material,"
        " coalesce(mi.cut_size, '') as cut_size,"
        " cast(coalesce(w.qty, 0) as signed) as qty,"
        " w.planned_start_date as job_card_date,"
        " 'Work Order' as source"
        " from " + WO + " w"
        " left join " + MI + " mi on mi.item_code = w.production_item"
        " where w.docstatus = 1"
        "   and coalesce(w.status, '') not in"
        "       ('Completed', 'Stopped', 'Closed', 'Cancelled')",
        as_dict=True)


def job_cards(material=None, show_done=0, **kwargs):
    show_done = int(show_done or 0)
    where = ["coalesce(i.is_deleted, 0) = 0"]
    args = []
    if material:
        where.append("i.material = %s")
        args.append(material)

    rows = frappe.db.sql(
        "select i.name as source_row, j.job_card_no,"
        " coalesce(j.child_code, '') as item_code,"
        " coalesce(i.part, '') as part,"
        " coalesce(i.material, '') as material,"
        " coalesce(i.cutting_size, '') as cut_size,"
        " coalesce(i.job_card_qty, 0) as qty,"
        " j.job_card_date,"
        " 'Upload' as source"
        " from " + JCI + " i join " + JC + " j on j.name = i.parent"
        " where " + " and ".join(where)
        + " order by j.job_card_date desc, j.job_card_no, i.idx",
        args, as_dict=True)

    # Work Orders are the job cards in the ERPNext world. The material
    # filter is applied here rather than in SQL, because their material
    # comes from the master and not from the order.
    for wo in _work_order_rows():
        if material and wo["material"] != material:
            continue
        rows.append(wo)

    given = _given_by_row()
    out = []
    for r in rows:
        r["given"] = given.get(r["source_row"], 0)
        r["left"] = max(0, int(r["qty"] or 0) - r["given"])
        r["job_card_date"] = str(r["job_card_date"] or "")
        if r["left"] <= 0 and not show_done:
            continue
        out.append(r)

    materials = sorted({r["material"] for r in out if r["material"]}
                       | {m[0] for m in frappe.db.sql(
                           "select distinct coalesce(material, '') from "
                           + JCI + " where coalesce(is_deleted, 0) = 0"
                           " and coalesce(material, '') != ''")})

    return {"success": True, "rows": out, "materials": materials,
            "count": len(out)}


def batches(limit=50, open_only=0, **kwargs):
    open_only = int(open_only or 0)
    where = ""
    if open_only:
        where = " where coalesce(b.status, '') = 'Open'"
    rows = frappe.db.sql(
        "select b.name, b.label, coalesce(b.material, '') as material,"
        " coalesce(b.status, '') as status, b.printed_on,"
        " coalesce(b.created_by_user, '') as created_by_user, b.creation,"
        " count(l.name) as job_cards,"
        " coalesce(sum(l.qty), 0) as qty_given,"
        " group_concat(distinct l.cut_size order by l.cut_size"
        "   separator ', ') as cut_sizes"
        " from " + CB + " b left join " + CBL + " l on l.parent = b.name"
        + where +
        " group by b.name order by b.creation desc limit %s",
        (int(limit or 50),), as_dict=True)
    for r in rows:
        r["creation"] = str(r["creation"] or "")[:16]
        r["printed_on"] = str(r["printed_on"] or "")[:16]
        r["qty_given"] = int(r["qty_given"] or 0)
        r["cut_sizes"] = r["cut_sizes"] or ""
    return {"success": True, "batches": rows, "count": len(rows)}


def _label_for(material):
    """EN9 - 22 Dec, with a suffix when that name is taken."""
    today = frappe.utils.nowdate()
    stamp = frappe.utils.formatdate(today, "d MMM")
    base = ("%s - %s" % (material or "Mixed", stamp)).strip()
    taken = {r[0] for r in frappe.db.sql(
        "select label from " + CB + " where label like %s", (base + "%",))}
    if base not in taken:
        return base
    n = 2
    while "%s (%d)" % (base, n) in taken:
        n += 1
    return "%s (%d)" % (base, n)


def _prepare(lines):
    """Validate the rows a user ticked. Rejects the whole request, not part."""
    if isinstance(lines, str):
        import json
        lines = json.loads(lines)
    if not lines:
        frappe.throw("Pick at least one job card.")

    given = _given_by_row()
    out = []
    errors = []
    materials = set()

    for entry in lines:
        source_row = (entry.get("source_row") or "").strip()
        qty = int(entry.get("qty") or 0)
        src = frappe.db.sql(
            "select i.name, j.job_card_no, coalesce(j.child_code,'')"
            " as item_code, coalesce(i.part,'') as part,"
            " coalesce(i.material,'') as material,"
            " coalesce(i.cutting_size,'') as cut_size,"
            " coalesce(i.job_card_qty,0) as qty"
            " from " + JCI + " i join " + JC + " j on j.name = i.parent"
            " where i.name = %s", (source_row,), as_dict=True)
        if not src:
            src = [r for r in _work_order_rows()
                   if r["source_row"] == source_row]
        if not src:
            errors.append("Row %s no longer exists." % source_row)
            continue
        src = src[0]
        left = int(src["qty"]) - given.get(source_row, 0)
        if qty <= 0:
            errors.append("%s: quantity must be more than zero."
                          % src["job_card_no"])
            continue
        if qty > left:
            errors.append("%s: only %d left to cut, asked for %d."
                          % (src["job_card_no"], left, qty))
            continue
        materials.add(src["material"])
        out.append({
            "source_row": source_row,
            "job_card_no": src["job_card_no"],
            "item_code": src["item_code"],
            "part": src["part"],
            "material": src["material"],
            "cut_size": src["cut_size"],
            "qty": qty,
        })

    if errors:
        frappe.local.response["http_status_code"] = 400
        return None, {"success": False, "errors": errors}
    return (out, materials), None


def create_batch(lines=None, remarks=None, **kwargs):
    prepared, err = _prepare(lines)
    if err:
        return err
    rows, materials = prepared
    material = list(materials)[0] if len(materials) == 1 else "Mixed"

    doc = frappe.get_doc({
        "doctype": "MES Cutting Batch",
        "label": _label_for(material),
        "material": material,
        "status": "Open",
        "created_by_user": frappe.session.user,
        "remarks": remarks or "",
        "lines": rows,
    })
    doc.insert(ignore_permissions=True)
    frappe.db.commit()
    return {"success": True, "batch": doc.name, "label": doc.label,
            "lines": len(rows)}


def add_to_batch(name, lines=None, **kwargs):
    if not frappe.db.exists("MES Cutting Batch", name):
        frappe.local.response["http_status_code"] = 404
        return {"success": False, "error": "Batch %s not found." % name}
    doc = frappe.get_doc("MES Cutting Batch", name)
    if doc.status == "Cancelled":
        frappe.local.response["http_status_code"] = 400
        return {"success": False,
                "errors": ["%s is cancelled." % doc.label]}

    prepared, err = _prepare(lines)
    if err:
        return err
    rows, materials = prepared
    for row in rows:
        doc.append("lines", row)
    if doc.material != "Mixed" and materials != {doc.material}:
        doc.material = "Mixed"
    doc.save(ignore_permissions=True)
    frappe.db.commit()
    return {"success": True, "batch": doc.name, "label": doc.label,
            "added": len(rows), "total_lines": len(doc.lines)}


def batch_detail(name, **kwargs):
    if not frappe.db.exists("MES Cutting Batch", name):
        frappe.local.response["http_status_code"] = 404
        return {"success": False, "error": "Batch %s not found." % name}
    doc = frappe.get_doc("MES Cutting Batch", name)
    lines = [{
        "job_card_no": l.job_card_no, "item_code": l.item_code,
        "part": l.part, "material": l.material,
        "cut_size": l.cut_size, "qty": int(l.qty or 0),
    } for l in doc.lines]
    return {"success": True, "batch": {
        "name": doc.name, "label": doc.label, "material": doc.material,
        "status": doc.status, "remarks": doc.remarks or "",
        "created_by_user": doc.created_by_user or "",
        "created": str(doc.creation or "")[:16],
        "printed_on": str(doc.printed_on or "")[:16],
        "total_qty": sum(l["qty"] for l in lines),
    }, "lines": lines}


def mark_printed(name, **kwargs):
    if not frappe.db.exists("MES Cutting Batch", name):
        frappe.local.response["http_status_code"] = 404
        return {"success": False, "error": "Batch %s not found." % name}
    frappe.db.set_value("MES Cutting Batch", name, {
        "status": "Printed", "printed_on": frappe.utils.now(),
    })
    frappe.db.commit()
    return {"success": True, "batch": name, "status": "Printed"}
