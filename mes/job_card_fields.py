"""Custom fields that hold MES job card data, and the one time data migration.

Run the migration after `bench migrate`:
    bench --site <site> execute mes.job_card_fields.migrate
    bench --site <site> execute mes.job_card_fields.migrate --kwargs "{'dry_run': 0}"
"""

import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields
from frappe.utils import cint

from mes.job_card_store import OPERATION_KEYS, STAGE_KEYS, STAGES, create_views
from mes.work_order import HEADER_KEYS, create_work_order, work_order_for

# (key, fieldtype, label). Custom fieldname is "custom_mes_" + key.
WORK_ORDER_FIELDS = (
    ("item_id", "Int", "MES Row ID"),
    ("item_name", "Small Text", "MES Item Name"),
    ("assembly_name", "Small Text", "Assembly Name"),
    ("work_order_no", "Data", "MES Work Order No"),
    ("so_date", "Date", "SO Date"),
    ("final_status", "Data", "MES Status"),
    ("erp_status", "Data", "ERP Status"),
    ("material", "Data", "Material"),
    ("size", "Data", "Size"),
    ("so_qty", "Int", "SO Qty"),
    ("part", "Data", "Part"),
    ("dia", "Data", "Dia"),
    ("length", "Data", "Length"),
    ("rejected_qty", "Int", "Rejected Qty"),
    ("hold_qty", "Int", "Hold Qty"),
    ("revoked_qty", "Int", "Revoked Qty"),
    ("merged_qty", "Int", "Merged Qty"),
    ("rework_qty", "Int", "Rework Qty"),
    ("advance_stock", "Data", "Advance Stock"),
    ("wip_status", "Data", "WIP Stage"),
    ("wip_stage_days", "Int", "WIP Stage Days"),
    ("total_days", "Int", "Total Days"),
    ("is_priority", "Check", "Priority"),
    ("is_auto_oee", "Check", "Auto OEE"),
    ("rejection_reason", "Data", "Rejection Reason"),
    ("rm_hold_reason", "Data", "RM Hold Reason"),
    ("hold_reason", "Data", "Hold Reason"),
    ("remarks", "Small Text", "MES Remarks"),
)

# key -> (fieldtype, label), for operations and stages
PROCESS_FIELDS = {
    "days": ("Int", "Planned Days"),
    "is_completed": ("Check", "Completed"),
    "lead_date": ("Date", "Lead Date"),
    "end_date": ("Date", "End Date"),
    "in_time": ("Datetime", "In Time"),
    "out_time": ("Datetime", "Out Time"),
    "actual_days": ("Int", "Actual Days"),
    "is_subcontract": ("Check", "Subcontracted"),
    "vendor_name": ("Data", "Vendor"),
    "subcontract_lead_days": ("Int", "Subcontract Lead Days"),
    "subcontract_start_date": ("Date", "Subcontract Start"),
    "subcontract_expected_date": ("Date", "Subcontract Expected"),
}


def _chain(definitions, after):
    result = []
    for fieldname, fieldtype, label in definitions:
        result.append({"fieldname": fieldname, "fieldtype": fieldtype, "label": label,
                       "insert_after": after, "allow_on_submit": 1, "no_copy": 1})
        after = fieldname
    return result


def ensure_custom_fields():
    work_order = [("custom_mes_" + k, t, l) for k, t, l in WORK_ORDER_FIELDS]
    for stage, process_name, _position in STAGES:
        work_order.append(("custom_mes_{0}_required".format(stage), "Check",
                           process_name + " Required"))
        for key in STAGE_KEYS:
            fieldtype, label = PROCESS_FIELDS[key]
            work_order.append(("custom_mes_{0}_{1}".format(stage, key), fieldtype,
                               process_name + " " + label))
    operation = [("custom_mes_" + k,) + PROCESS_FIELDS[k] for k in OPERATION_KEYS]
    create_custom_fields({
        "Work Order": _chain(work_order, "custom_mes_cutting_size"),
        "Work Order Operation": _chain(operation, "operation"),
    }, update=True)
    create_views()


def _key(name):
    return " ".join((name or "").split()).lower()


def _migrate_row(card, item, days):
    """Create or update the Work Order for one old job card row."""
    from mes.work_order import process_rows, set_row

    name = work_order_for(card.job_card_no, item.legacy_id)
    if not name:
        # Work Orders made by the earlier code have no row id yet.
        name = frappe.db.get_value("Work Order", {
            "custom_mes_job_card_no": card.job_card_no, "docstatus": ("<", 2),
            "custom_mes_item_id": ("in", (0, None))})
    if not name:
        data = dict(card)
        data.update({k: item.get(k) for k in HEADER_KEYS if item.get(k) is not None})
        data.update({"qty": item.job_card_qty, "delivery_date": item.delivery_date})
        name = create_work_order(
            data, [d.process_name for d in days], [d.days for d in days],
            item_id=item.legacy_id).name

    values = {"custom_mes_" + k: card.get(k) for k in HEADER_KEYS
              if card.get(k) is not None}
    for key, _type, _label in WORK_ORDER_FIELDS:
        source = card if key in ("assembly_name", "work_order_no", "so_date",
                                 "final_status", "erp_status") else item
        if source.get(key) is not None:
            values["custom_mes_" + key] = source.get(key)
    values["custom_mes_item_id"] = item.legacy_id
    wanted = {_key(d.process_name) for d in days}
    for stage, process_name, _position in STAGES:
        values["custom_mes_{0}_required".format(stage)] = int(_key(process_name) in wanted)
    frappe.db.set_value("Work Order", name, values, update_modified=False)

    targets = {}
    for row in process_rows(name):
        targets.setdefault(_key(row.process_name), []).append(row)
    unmatched = []
    for day in days:
        rows = targets.get(_key(day.process_name))
        if not rows:
            unmatched.append((card.job_card_no, day.process_name))
            continue
        row = rows.pop(0)
        keys = STAGE_KEYS if "::" in row.name else OPERATION_KEYS
        set_row(name, row, {k: day.get(k) for k in keys if day.get(k) is not None})
    return unmatched


def migrate(dry_run=1):
    """Copy the old MES Job Card tables onto Work Orders. Safe to repeat."""
    dry_run = cint(dry_run)
    ensure_custom_fields()
    report = {"rows": 0, "failed": [], "unmatched_stages": []}

    for card in frappe.get_all("MES Job Card", fields=["*"]):
        items = frappe.get_all(
            "MES Job Card Item", filters={"parent": card.name, "is_deleted": 0},
            fields=["*"], order_by="idx")
        days = frappe.get_all(
            "MES Job Card Process Day", filters={"job_card": card.name},
            fields=["*"], order_by="legacy_id, creation, name")
        for item in items:
            # A dry run does the same work, then rolls it back.
            frappe.db.savepoint("mes_migrate")
            try:
                if not item.legacy_id:
                    frappe.throw("Row has no legacy_id: " + item.name)
                report["unmatched_stages"] += _migrate_row(card, item, days)
                report["rows"] += 1
                if dry_run:
                    frappe.db.rollback(save_point="mes_migrate")
            except Exception as exc:
                frappe.db.rollback(save_point="mes_migrate")
                frappe.clear_messages()
                report["failed"].append((card.job_card_no, str(exc)))

    if not dry_run:
        frappe.db.commit()
    for key, value in report.items():
        print(key, value if isinstance(value, int) else (len(value), value[:20]))
    return report
