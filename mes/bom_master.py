"""ERPNext BOM is the master for process routes and parent/child links.

    MES Item Process Route Step  ->  BOM Operation   (view vw_mes_bom_route_step)
    MES BOM Link                 ->  BOM Item        (view vw_mes_bom_link)

Only the default, active, submitted BOM of an item is used. Changing operations or
items creates and submits a new BOM version.

One time, to create BOMs from imported MES data for items that have none:
    bench --site <site> execute mes.bom_master.build_boms
    bench --site <site> execute mes.bom_master.build_boms --kwargs "{'dry_run': 0, 'limit': 20}"
"""

import frappe
from frappe import _
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields

from mes.bom_route import SHOP_FIELDS
from mes.bom_route import ensure_custom_fields as ensure_operation_fields

ROUTE_STEPS = "`vw_mes_bom_route_step`"
BOM_LINKS = "`vw_mes_bom_link`"

CURRENT = "b.docstatus = 1 and b.is_active = 1 and b.is_default = 1"


def ensure_schema():
    """Runs after install and after every migrate. Safe to repeat."""
    ensure_operation_fields()
    create_custom_fields({
        "BOM": [{"fieldname": "custom_mes_bom_no", "fieldtype": "Data",
                 "label": "MES BOM No", "insert_after": "item_name"}],
        "BOM Item": [
            {"fieldname": "custom_make_buy", "fieldtype": "Select", "options": "\nA\nI",
             "label": "MES Make/Buy", "insert_after": "bom_no"},
            {"fieldname": "custom_cutting_size", "fieldtype": "Data",
             "label": "Cutting Size", "insert_after": "custom_make_buy"},
            {"fieldname": "custom_mes_is_alternate", "fieldtype": "Check",
             "label": "MES Alternate", "insert_after": "custom_cutting_size"},
            {"fieldname": "custom_mes_link_id", "fieldtype": "Int", "read_only": 1,
             "label": "MES Link ID", "insert_after": "custom_mes_is_alternate"},
        ],
    }, update=True)
    create_views()


def create_views():
    shop = ", ".join(
        "o.{0} as {1}".format(column, source)
        for source, (column, _type, _label) in SHOP_FIELDS.items())

    frappe.db.sql_ddl(
        "create or replace view " + ROUTE_STEPS + " as"
        " select o.name, b.item as parent, o.idx as step_no, o.idx,"
        " o.operation as mes_process, 'MES Item Process Route' as parenttype,"
        " 0 as legacy_id, " + shop +
        " from `tabBOM` b join `tabBOM Operation` o"
        "   on o.parent = b.name and o.parenttype = 'BOM'"
        " where " + CURRENT)

    frappe.db.sql_ddl(
        "create or replace view " + BOM_LINKS + " as"
        " select i.name, coalesce(nullif(i.custom_mes_link_id, 0), mod(crc32(i.name), 2000000000)) as legacy_id,"
        " b.item as parent_code, i.item_code as child_code,"
        " coalesce(nullif(b.custom_mes_bom_no, ''), b.name) as bom_no, i.idx as sr_no,"
        " coalesce(nullif(i.custom_make_buy, ''),"
        "          if(coalesce(i.bom_no, '') = '', 'I', 'A')) as make_buy,"
        " coalesce(i.custom_mes_is_alternate, 0) as is_alternate,"
        " i.qty / coalesce(nullif(b.quantity, 0), 1) as quantity, i.uom,"
        " i.custom_cutting_size as cutting_size"
        " from `tabBOM` b join `tabBOM Item` i"
        "   on i.parent = b.name and i.parenttype = 'BOM'"
        " where " + CURRENT)


def current_bom(item_code):
    return frappe.db.get_value(
        "BOM", {"item": item_code, "docstatus": 1, "is_active": 1, "is_default": 1})


def has_route(item_code):
    return bool(frappe.db.sql(
        "select 1 from " + ROUTE_STEPS + " where parent = %s limit 1", (item_code,)))


# ---------------------------------------------------------------- writes

# ERPNext needs a workstation on every operation; used when MES knows none.
UNASSIGNED = "MES Unassigned"


def default_workstation(operation):
    name = frappe.db.get_value("Operation", operation, "workstation")
    if name:
        return name
    if not frappe.db.exists("Workstation", UNASSIGNED):
        frappe.get_doc({"doctype": "Workstation", "workstation_name": UNASSIGNED,
                        "production_capacity": 1}).insert(ignore_permissions=True)
    return UNASSIGNED


def next_link_id():
    used = frappe.db.sql("select max(custom_mes_link_id) from `tabBOM Item`")[0][0] or 0
    legacy = 0
    if frappe.db.table_exists("MES BOM Link"):
        legacy = frappe.db.sql("select max(legacy_id) from `tabMES BOM Link`")[0][0] or 0
    return int(max(used, legacy)) + 1

def _new_version(item_code):
    name = current_bom(item_code)
    if not name:
        frappe.throw(_("{0} has no submitted default BOM. Create its BOM with raw "
                       "materials in ERPNext first.").format(item_code))
    doc = frappe.copy_doc(frappe.get_doc("BOM", name))
    doc.is_active = 1
    doc.is_default = 1
    return doc


def _save(doc):
    doc.flags.ignore_permissions = True
    doc.insert()
    doc.submit()
    return doc.name


def set_operations(item_code, operations):
    """Replace the route. Rows that stay keep their times and shop fields."""
    doc = _new_version(item_code)
    old = {}
    for row in doc.operations:
        old.setdefault(row.operation, []).append(row)

    doc.set("operations", [])
    doc.with_operations = 1
    for operation in operations:
        if old.get(operation):
            doc.append("operations", old[operation].pop(0))
        else:
            doc.append("operations", {"operation": operation, "time_in_mins": 1,
                                      "workstation": default_workstation(operation)})

    for index, row in enumerate(doc.operations, 1):
        row.idx = index
        row.sequence_id = index
        if not row.workstation and not row.workstation_type:
            row.workstation = default_workstation(row.operation)
    return _save(doc)


def add_item(parent, child, qty=1, uom=None, make_buy=None, link_id=0):
    doc = _new_version(parent)
    doc.append("items", {
        "item_code": child,
        "qty": float(qty or 1) * (doc.quantity or 1),
        "uom": uom or frappe.db.get_value("Item", child, "stock_uom"),
        "custom_make_buy": make_buy or None,
        "custom_mes_link_id": link_id,
    })
    return _save(doc)


def _link(link_id):
    rows = frappe.db.sql(
        "select name, parent_code from " + BOM_LINKS + " where legacy_id = %s limit 2",
        (int(link_id),), as_dict=True)
    return rows[0] if len(rows) == 1 else None


def _row_index(link):
    return frappe.db.get_value("BOM Item", link.name, "idx") - 1


def update_link(link_id, qty, uom=None, make_buy=None, sr_no=None):
    link = _link(link_id)
    if not link:
        return False
    index = _row_index(link)
    doc = _new_version(link.parent_code)
    row = doc.items[index]
    row.qty = float(qty or 1) * (doc.quantity or 1)
    if uom:
        row.uom = uom
    row.custom_make_buy = make_buy or None
    row.custom_mes_link_id = int(link_id)
    if sr_no:
        doc.items.pop(index)
        doc.items.insert(max(int(sr_no) - 1, 0), row)
        for position, item in enumerate(doc.items, 1):
            item.idx = position
    _save(doc)
    return True


def remove_link(link_id):
    link = _link(link_id)
    if not link:
        return False
    index = _row_index(link)
    doc = _new_version(link.parent_code)
    doc.items.pop(index)
    if not doc.items:
        frappe.throw(_("A BOM needs at least one item. Cancel the BOM in ERPNext instead."))
    for position, item in enumerate(doc.items, 1):
        item.idx = position
    _save(doc)
    return True


# ---------------------------------------------------------------- one time

def _draft_bom(item_code, company):
    links = frappe.db.sql(
        "select child_code, quantity, uom, make_buy, cutting_size, is_alternate, legacy_id"
        " from `tabMES BOM Link` where parent_code = %s order by sr_no",
        (item_code,), as_dict=True)
    steps = frappe.db.sql(
        "select * from `tabMES Item Process Route Step` where parent = %s"
        " order by step_no, idx", (item_code,), as_dict=True)

    doc = frappe.new_doc("BOM")
    doc.item = item_code
    doc.company = company
    doc.quantity = 1
    doc.is_active = 1
    doc.is_default = 1
    doc.with_operations = 1 if steps else 0

    for link in links:
        if link.is_alternate:
            continue  # alternates belong in Item Alternative
        doc.append("items", {
            "item_code": link.child_code,
            "qty": link.quantity or 1,
            "uom": frappe.db.get_value("Item", link.child_code, "stock_uom"),
            "custom_make_buy": link.make_buy if link.make_buy in ("A", "I") else None,
            "custom_cutting_size": link.cutting_size,
            "custom_mes_link_id": link.legacy_id,
            "bom_no": current_bom(link.child_code),
        })

    for index, step in enumerate(steps, 1):
        seconds = (step.cycle_seconds or 0) + (step.load_unload_seconds or 0)
        row = {
            "operation": step.mes_process,
            "time_in_mins": seconds / 60 if seconds else 1,
            "sequence_id": index,
            "workstation": frappe.db.get_value(
                "MES Item Process Machine",
                {"item_code": item_code, "step_no": step.step_no, "is_main": 1},
                "machine") or default_workstation(step.mes_process),
        }
        for source, (column, _type, _label) in SHOP_FIELDS.items():
            row[column] = step.get(source)
        doc.append("operations", row)
    return doc


def _bottom_up(codes, children):
    """Sub-assemblies before their parents."""
    ordered, seen = [], set()
    for start in sorted(codes):
        stack = [(start, False)]
        while stack:
            code, children_done = stack.pop()
            if children_done:
                if code in codes:
                    ordered.append(code)
            elif code not in seen:
                seen.add(code)
                stack.append((code, True))
                stack.extend((child, False) for child in children.get(code, []))
    return ordered


def build_boms(dry_run=1, limit=None):
    """BOMs for items that have none, built from the bottom up."""
    dry_run = int(dry_run)
    if not dry_run:
        ensure_schema()
    company = frappe.db.get_single_value("Global Defaults", "default_company")
    children = {}
    for parent, child in frappe.db.sql(
            "select parent_code, child_code from `tabMES BOM Link`"
            " where coalesce(is_alternate, 0) = 0"):
        children.setdefault(parent, []).append(child)
    routed = {r[0] for r in frappe.db.sql("select name from `tabMES Item Process Route`")}
    codes = _bottom_up(routed | set(children), children)

    report = {"items": len(codes), "has_bom": 0, "no_materials": 0,
              "to_create": 0, "created": 0, "failed": []}

    for code in codes:
        if limit and report["to_create"] >= int(limit):
            break
        if frappe.db.exists("BOM", {"item": code, "docstatus": ("<", 2)}):
            report["has_bom"] += 1
            continue
        if not frappe.db.exists("MES BOM Link", {"parent_code": code, "is_alternate": 0}):
            report["no_materials"] += 1
            continue
        report["to_create"] += 1
        if dry_run:
            continue
        frappe.db.savepoint("mes_bom")
        try:
            _save(_draft_bom(code, company))
            report["created"] += 1
            frappe.db.commit()
        except Exception as exc:
            frappe.db.rollback(save_point="mes_bom")
            report["failed"].append((code, str(exc)))

    print({k: v for k, v in report.items() if k != "failed"})
    print("failed:", len(report["failed"]), report["failed"][:20])
    return report