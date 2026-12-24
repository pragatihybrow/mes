"""One job card on screen: an ERPNext Work Order and its operations.

    GET /api/wo/list
    GET /api/wo/detail/<work_order>

ERPNext stores one Job Card per operation. This presents them as a
single job card with process rows, the way the Flask system did, and
fills each row with what MES holds and ERPNext does not: setup minutes,
the main and alternate machines, and the tool lines.
"""

import frappe

from mes.bom_master import ROUTE_STEPS
from mes.shop_masters import WORKSTATIONS

ST = ROUTE_STEPS
IPM = "`tabMES Item Process Machine`"
IPT = "`tabMES Item Process Tool`"
MC = WORKSTATIONS


def wo_list(limit=100, **kwargs):
    rows = frappe.get_all(
        "Work Order",
        fields=["name", "production_item", "item_name", "qty", "status",
                "planned_start_date"],
        filters={"docstatus": ["<", 2]},
        order_by="creation desc", limit=int(limit or 100))
    for r in rows:
        r["label"] = "%s  %s  (%s)" % (
            r["name"], r["production_item"], r["status"])
    return {"success": True, "work_orders": rows, "count": len(rows)}


def _step_for(item_code, operation):
    rows = frappe.db.sql(
        "select step_no, coalesce(cycle_seconds, 0) as cycle_seconds,"
        " coalesce(load_unload_seconds, 0) as load_unload_seconds,"
        " coalesce(setup_minutes, 0) as setup_minutes,"
        " coalesce(times_set_by_user, 0) as times_by_user,"
        " coalesce(setup_set_by_user, 0) as setup_by_user"
        " from " + ST + " where parent = %s and mes_process = %s"
        " order by step_no limit 1", (item_code, operation), as_dict=True)
    return rows[0] if rows else None


def wo_detail(name, **kwargs):
    name = (name or "").strip()
    if not name or not frappe.db.exists("Work Order", name):
        frappe.local.response["http_status_code"] = 404
        return {"success": False, "error": "Work Order %s not found." % name}

    wo = frappe.db.get_value(
        "Work Order", name,
        ["production_item", "item_name", "qty", "produced_qty", "status",
         "bom_no", "company", "planned_start_date", "expected_delivery_date"],
        as_dict=True)
    qty = float(wo.get("qty") or 0)
    item_code = wo.get("production_item")

    cards = frappe.get_all(
        "Job Card", filters={"work_order": name},
        fields=["name", "operation", "workstation", "for_quantity",
                "total_completed_qty", "status", "sequence_id"],
        order_by="sequence_id asc, creation asc")

    rows = []
    setup_total = 0
    run_total = 0.0
    missing = 0

    for index, c in enumerate(cards, start=1):
        step = _step_for(item_code, c["operation"])
        row = {
            "no": index,
            "job_card": c["name"],
            "process": c["operation"],
            "workstation": c["workstation"] or "",
            "for_quantity": float(c["for_quantity"] or 0),
            "completed_qty": float(c["total_completed_qty"] or 0),
            "status": c["status"] or "",
            "step_no": None,
            "setup_minutes": None,
            "cycle_seconds": None,
            "load_unload_seconds": None,
            "machines": [],
            "tool_count": 0,
            "has_times": False,
        }

        if step:
            row["step_no"] = step["step_no"]
            row["setup_minutes"] = int(step["setup_minutes"] or 0)
            row["cycle_seconds"] = int(step["cycle_seconds"] or 0)
            row["load_unload_seconds"] = int(step["load_unload_seconds"] or 0)
            row["has_times"] = bool(row["cycle_seconds"]
                                    or row["load_unload_seconds"])
            row["times_by_user"] = bool(step["times_by_user"])
            row["setup_by_user"] = bool(step["setup_by_user"])

            row["machines"] = frappe.db.sql(
                "select p.machine, p.is_main,"
                " coalesce(mc.machine_name, '') as machine_name"
                " from " + IPM + " p left join " + MC + " mc"
                "   on mc.name = p.machine"
                " where p.item_code = %s and p.step_no = %s"
                " order by p.is_main desc, p.machine",
                (item_code, step["step_no"]), as_dict=True)
            row["tool_count"] = frappe.db.sql(
                "select count(distinct line_no) from " + IPT
                + " where item_code = %s and step_no = %s",
                (item_code, step["step_no"]))[0][0]

            setup_total += row["setup_minutes"]
            run_total += ((row["cycle_seconds"] + row["load_unload_seconds"])
                          * qty) / 60.0
        if not row["has_times"]:
            missing += 1

        rows.append(row)

    return {
        "success": True,
        "work_order": {
            "name": name,
            "item_code": item_code,
            "item_name": wo.get("item_name") or "",
            "qty": qty,
            "produced_qty": float(wo.get("produced_qty") or 0),
            "status": wo.get("status") or "",
            "bom_no": wo.get("bom_no") or "",
            "planned_start_date": str(wo.get("planned_start_date") or ""),
            "expected_delivery_date":
                str(wo.get("expected_delivery_date") or ""),
        },
        "totals": {
            "processes": len(rows),
            "setup_minutes": setup_total,
            "run_minutes": int(round(run_total)),
            "without_times": missing,
        },
        "rows": rows,
    }
