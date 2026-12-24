"""Compare MES process routes with ERPNext BOM operations, then move shop data to BOM.

    bench --site <site> execute mes.bom_route.compare
    bench --site <site> execute mes.bom_route.copy_shop_fields
    bench --site <site> execute mes.bom_route.copy_shop_fields --kwargs "{'dry_run': 0}"

The BOM used for an item is its default, active, submitted BOM.
compare() writes only a CSV report. Nothing here edits MES routes or BOM operations.
"""

import csv

import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields

# MES stages that ERPNext handles outside BOM operations
# (stock entries and Quality Inspection). Remove "drawing" if it is an Operation.
NOT_OPERATIONS = {"drawing", "raw material", "quality check", "store"}

# MES route step field -> custom field on BOM Operation
SHOP_FIELDS = {
    "cycle_seconds": ("custom_cycle_seconds", "Int", "Cycle Seconds"),
    "load_unload_seconds": ("custom_load_unload_seconds", "Int", "Load/Unload Seconds"),
    "setup_minutes": ("custom_setup_minutes", "Int", "Setup Minutes"),
    "plan_with": ("custom_plan_with", "Data", "Plan With"),
    "inspection_every_pcs": ("custom_inspection_every_pcs", "Int", "Inspect Every (Pcs)"),
    "inspection_every_min": ("custom_inspection_every_min", "Int", "Inspect Every (Min)"),
    "tool_change_every_pcs": ("custom_tool_change_every_pcs", "Int", "Tool Change Every (Pcs)"),
    "tool_change_every_min": ("custom_tool_change_every_min", "Int", "Tool Change Every (Min)"),
    "fixture": ("custom_fixture", "Data", "Fixture"),
    "times_set_by_user": ("custom_times_set_by_user", "Check", "Times Set By User"),
    "setup_set_by_user": ("custom_setup_set_by_user", "Check", "Setup Set By User"),
}


def _key(name):
    return " ".join((name or "").split()).lower()


def ensure_custom_fields():
    """allow_on_submit lets shop times change without amending the BOM."""
    fields, after = [], "time_in_mins"
    for fieldname, fieldtype, label in SHOP_FIELDS.values():
        fields.append({"fieldname": fieldname, "fieldtype": fieldtype, "label": label,
                       "insert_after": after, "allow_on_submit": 1})
        after = fieldname
    create_custom_fields({"BOM Operation": fields}, update=True)


def _mes_routes():
    columns = ", ".join(SHOP_FIELDS)
    rows = frappe.db.sql(
        "select parent, mes_process as operation, " + columns +
        " from `tabMES Item Process Route Step`"
        " where parenttype = 'MES Item Process Route'"
        " order by parent, step_no, idx", as_dict=True)
    routes = {}
    for row in rows:
        steps = routes.setdefault(row.parent, [])
        if _key(row.operation) not in NOT_OPERATIONS:
            steps.append(row)
    return routes


def _bom_routes():
    rows = frappe.db.sql(
        "select b.item, b.name as bom, o.name as row_name, o.operation"
        " from `tabBOM` b"
        " left join `tabBOM Operation` o"
        "   on o.parent = b.name and o.parenttype = 'BOM'"
        " where b.docstatus = 1 and b.is_active = 1 and b.is_default = 1"
        " order by b.item, o.idx", as_dict=True)
    routes = {}
    for row in rows:
        entry = routes.setdefault(row.item, {"bom": row.bom, "steps": []})
        if row.operation and _key(row.operation) not in NOT_OPERATIONS:
            entry["steps"].append(row)
    return routes


def _status(mes, bom):
    if not bom:
        return "NO_BOM"
    a = [_key(s.operation) for s in mes]
    b = [_key(s.operation) for s in bom["steps"]]
    if a == b:
        return "MATCH"
    if not b:
        return "BOM_HAS_NO_OPERATIONS"
    if sorted(a) == sorted(b):
        return "ORDER_DIFFERS"
    return "OPERATIONS_DIFFER"


def compare():
    """Write one CSV row per MES route and print the totals."""
    boms = _bom_routes()
    totals = {}
    path = frappe.get_site_path("private", "files", "mes_route_vs_bom.csv")

    with open(path, "w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["item", "status", "bom", "mes_route", "bom_route"])
        for item, mes in _mes_routes().items():
            bom = boms.get(item)
            status = _status(mes, bom)
            totals[status] = totals.get(status, 0) + 1
            writer.writerow([
                item, status, bom["bom"] if bom else "",
                " > ".join(s.operation for s in mes),
                " > ".join(s.operation for s in bom["steps"]) if bom else "",
            ])

    print(totals)
    print("report:", path)
    return totals


def copy_shop_fields(dry_run=1):
    """Fill blank shop fields on BOM Operation, only where the two routes match."""
    dry_run = int(dry_run)
    if not dry_run:
        ensure_custom_fields()

    boms = _bom_routes()
    targets = [f[0] for f in SHOP_FIELDS.values()]
    report = {"matched_items": 0, "rows_to_update": 0}

    for item, mes in _mes_routes().items():
        bom = boms.get(item)
        if _status(mes, bom) != "MATCH":
            continue
        report["matched_items"] += 1

        for step, row in zip(mes, bom["steps"]):
            current = {}
            if frappe.db.has_column("BOM Operation", targets[0]):
                current = frappe.db.get_value(
                    "BOM Operation", row.row_name, targets, as_dict=True)
            values = {
                target: step.get(source)
                for source, (target, _type, _label) in SHOP_FIELDS.items()
                if step.get(source) and not current.get(target)
            }
            if not values:
                continue
            report["rows_to_update"] += 1
            if not dry_run:
                frappe.db.set_value("BOM Operation", row.row_name, values,
                                    update_modified=False)

    if not dry_run:
        frappe.db.commit()
    print(report)
    return report
