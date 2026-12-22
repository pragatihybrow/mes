
import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields
from frappe.utils import cint

# (MES field, fieldtype, label). Custom fieldname is "custom_mes_" + MES field.
WORK_ORDER_FIELDS = (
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
    ("is_priority", "Check", "Priority"),
    ("rejection_reason", "Data", "Rejection Reason"),
    ("rm_hold_reason", "Data", "RM Hold Reason"),
    ("hold_reason", "Data", "Hold Reason"),
    ("remarks", "Small Text", "MES Remarks"),
)

JOB_CARD_FIELDS = (
    ("days", "Int", "Planned Days"),
    ("lead_date", "Date", "Lead Date"),
    ("end_date", "Date", "End Date"),
    ("in_time", "Datetime", "In Time"),
    ("out_time", "Datetime", "Out Time"),
    ("actual_days", "Int", "Actual Days"),
    ("is_subcontract", "Check", "Subcontracted"),
    ("vendor_name", "Data", "Vendor"),
    ("subcontract_lead_days", "Int", "Subcontract Lead Days"),
    ("subcontract_start_date", "Date", "Subcontract Start"),
    ("subcontract_expected_date", "Date", "Subcontract Expected"),
)


def _definitions(fields, after):
    result = []
    for source, fieldtype, label in fields:
        fieldname = "custom_mes_" + source
        result.append({"fieldname": fieldname, "fieldtype": fieldtype, "label": label,
                       "insert_after": after, "allow_on_submit": 1, "no_copy": 1})
        after = fieldname
    return result


def ensure_custom_fields():
    create_custom_fields({
        "Work Order": _definitions(WORK_ORDER_FIELDS, "custom_mes_cutting_size"),
        "Job Card": _definitions(JOB_CARD_FIELDS, "operation"),
    }, update=True)


def _values(row, fields):
    return {"custom_mes_" + f[0]: row.get(f[0]) for f in fields
            if row.get(f[0]) is not None}


def _key(name):
    return " ".join((name or "").split()).lower()


def copy_data(dry_run=1):
    dry_run = cint(dry_run)
    if not dry_run:
        ensure_custom_fields()

    report = {"work_orders": 0, "job_cards": 0, "no_work_order": [],
              "multiple_items": [], "unmatched_stages": []}

    for card in frappe.get_all("MES Job Card", fields=["name", "job_card_no"]):
        work_order = frappe.db.get_value("Work Order", {
            "custom_mes_job_card_no": card.job_card_no, "docstatus": ("<", 2)})
        if not work_order:
            report["no_work_order"].append(card.job_card_no)
            continue

        items = frappe.get_all(
            "MES Job Card Item", filters={"parent": card.name, "is_deleted": 0},
            fields=["*"], order_by="idx")
        if len(items) > 1:
            report["multiple_items"].append(card.job_card_no)
        elif items:
            report["work_orders"] += 1
            if not dry_run:
                frappe.db.set_value("Work Order", work_order,
                                    _values(items[0], WORK_ORDER_FIELDS),
                                    update_modified=False)

        # operation name -> list of operations, each with its Job Card(s)
        operations = {}
        for jc in frappe.get_all(
                "Job Card", filters={"work_order": work_order, "docstatus": ("<", 2)},
                fields=["name", "operation", "operation_id"],
                order_by="sequence_id, creation"):
            group = operations.setdefault(_key(jc.operation), {})
            group.setdefault(jc.operation_id, []).append(jc.name)

        seen = {}
        for day in frappe.get_all(
                "MES Job Card Process Day", filters={"job_card": card.name},
                fields=["*"], order_by="legacy_id, creation, name"):
            key = _key(day.process_name)
            position = seen.get(key, 0)
            seen[key] = position + 1
            groups = list(operations.get(key, {}).values())
            if position >= len(groups):
                report["unmatched_stages"].append((card.job_card_no, day.process_name))
                continue
            for name in groups[position]:
                report["job_cards"] += 1
                if not dry_run:
                    frappe.db.set_value("Job Card", name, _values(day, JOB_CARD_FIELDS),
                                        update_modified=False)

    if not dry_run:
        frappe.db.commit()

    for key, value in report.items():
        print(key, value if isinstance(value, int) else (len(value), value[:20]))
    return report