"""MES Job Card -> ERPNext Work Order, MES process day -> ERPNext Job Card.

A Work Order is created as a draft when a job card is imported. Submitting it
creates one ERPNext Job Card per BOM operation. Submitting those Job Cards, and
the Manufacture stock entry, moves the MES stage so Data View stays current.

Drawing, Raw Material, Quality Check and Store are stages, not operations.
Cancelling an ERPNext Job Card or stock entry does not move the MES stage back.

One time, for job cards that already exist:
    bench --site <site> execute mes.work_order.create_for_job_cards
    bench --site <site> execute mes.work_order.create_for_job_cards --kwargs "{'dry_run': 0, 'limit': 20}"
"""

import frappe
from frappe import _
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields
from frappe.utils import cint, date_diff, now, today

from mes.bom_master import current_bom

BEFORE_OPERATIONS = ("drawing", "raw material")
NOT_STARTED = ("", "drawing", "raw material")
PD_ORDER = "order by (legacy_id is null), legacy_id, creation, name"


def ensure_custom_fields():
    fields, after = [], "production_item"
    for fieldname, fieldtype, label in (
            ("custom_mes_job_card_no", "Data", "MES Job Card No"),
            ("custom_mes_so_no", "Data", "MES SO No"),
            ("custom_mes_customer_name", "Data", "MES Customer"),
            ("custom_mes_parent_code", "Data", "MES Parent Item"),
            ("custom_mes_job_card_date", "Date", "MES Job Card Date"),
            ("custom_mes_cutting_size", "Data", "Cutting Size")):
        fields.append({"fieldname": fieldname, "fieldtype": fieldtype, "label": label,
                       "insert_after": after, "no_copy": 1,
                       "search_index": int(fieldname == "custom_mes_job_card_no")})
        after = fieldname
    create_custom_fields({"Work Order": fields}, update=True)


def work_order_for(job_card_no):
    return frappe.db.get_value(
        "Work Order", {"custom_mes_job_card_no": job_card_no, "docstatus": ("<", 2)})


def create_work_order(job_card):
    """Draft Work Order for an MES Job Card document. Returns its name."""
    existing = work_order_for(job_card.job_card_no)
    if existing:
        return existing

    row = job_card.items[0] if job_card.items else None
    if not row or cint(row.job_card_qty) <= 0:
        frappe.throw(_("Job card {0} has no quantity.").format(job_card.job_card_no))

    bom = current_bom(job_card.child_code)
    if not bom:
        frappe.throw(_("{0} has no submitted default BOM.").format(job_card.child_code))
    company, with_operations = frappe.db.get_value("BOM", bom, ["company", "with_operations"])
    if not with_operations:
        frappe.throw(_("BOM {0} has no operations.").format(bom))

    wip, finished = frappe.db.get_value(
        "Company", company, ["default_wip_warehouse", "default_fg_warehouse"])
    if not wip or not finished:
        frappe.throw(_("Set the default WIP and Finished Goods warehouses on Company {0}.")
                     .format(company))

    doc = frappe.new_doc("Work Order")
    doc.company = company
    doc.production_item = job_card.child_code
    doc.bom_no = bom
    doc.qty = cint(row.job_card_qty)
    # Sub-assemblies have their own job cards, so do not pull in their operations.
    doc.use_multi_level_bom = 0
    doc.wip_warehouse = wip
    doc.fg_warehouse = finished
    doc.expected_delivery_date = row.delivery_date
    doc.custom_mes_job_card_no = job_card.job_card_no
    doc.custom_mes_so_no = job_card.so_no
    doc.custom_mes_customer_name = job_card.customer_name
    doc.custom_mes_parent_code = job_card.parent_code
    doc.custom_mes_job_card_date = job_card.job_card_date
    doc.custom_mes_cutting_size = row.cutting_size
    doc.get_items_and_operations_from_bom()
    doc.insert(ignore_permissions=True)
    return doc.name


def create_for_job_cards(dry_run=1, limit=None, include_started=0):
    """Draft Work Orders for open MES job cards.

    Job cards already past Raw Material are skipped unless include_started=1,
    because their new ERPNext Job Cards would start from zero.
    """
    dry_run, include_started = cint(dry_run), cint(include_started)
    if not dry_run:
        ensure_custom_fields()

    names = frappe.get_all("MES Job Card", filters={"final_status": ("!=", "Completed")},
                           pluck="name", order_by="name")
    report = {"open": len(names), "has_work_order": 0, "started": 0, "to_create": 0,
              "created": 0, "failed": []}

    for name in names:
        if limit and report["to_create"] >= cint(limit):
            break
        job_card = frappe.get_doc("MES Job Card", name)
        if not dry_run and work_order_for(job_card.job_card_no):
            report["has_work_order"] += 1
            continue
        stage = (job_card.items[0].wip_status or "") if job_card.items else ""
        if stage.strip().lower() not in NOT_STARTED and not include_started:
            report["started"] += 1
            continue
        report["to_create"] += 1
        if dry_run:
            continue
        frappe.db.savepoint("mes_wo")
        try:
            create_work_order(job_card)
            report["created"] += 1
            frappe.db.commit()
        except Exception as exc:
            frappe.db.rollback(save_point="mes_wo")
            report["failed"].append((name, str(exc)))

    print({k: v for k, v in report.items() if k != "failed"})
    print("failed:", len(report["failed"]), report["failed"][:20])
    return report


# ---------------------------------------------------------------- ERPNext -> MES stage

def _process_days(job_card):
    return frappe.db.sql(
        "select name, process_name, is_completed, in_time"
        " from `tabMES Job Card Process Day` where job_card = %s " + PD_ORDER,
        (job_card,), as_dict=True)


def _complete(row):
    values = {"is_completed": 1, "out_time": now(), "end_date": today()}
    if row.in_time:
        values["actual_days"] = max(date_diff(today(), row.in_time), 0)
    else:
        values["in_time"] = now()
    frappe.db.set_value("MES Job Card Process Day", row.name, values)
    row.is_completed = 1


def _set_stage(job_card, rows, final_status=None):
    """The current stage is the first one not completed."""
    pending = next((row for row in rows if not row.is_completed), None)
    if pending and not pending.in_time:
        frappe.db.set_value("MES Job Card Process Day", pending.name, "in_time", now())
    stage = (pending or rows[-1]).process_name
    for item in frappe.get_all("MES Job Card Item", filters={"parent": job_card}, pluck="name"):
        frappe.db.set_value("MES Job Card Item", item, "wip_status", stage)
    if final_status:
        frappe.db.set_value("MES Job Card", job_card, "final_status", final_status)


def _mes_job_card(work_order):
    number = frappe.db.get_value("Work Order", work_order, "custom_mes_job_card_no")
    return number and frappe.db.get_value("MES Job Card", {"job_card_no": number})


def on_job_card_submit(doc, method=None):
    job_card = doc.work_order and _mes_job_card(doc.work_order)
    if not job_card:
        return
    # A batch-split operation has several Job Cards; wait for the last one.
    if frappe.db.exists("Job Card", {"work_order": doc.work_order, "docstatus": 0,
                                     "operation_id": doc.operation_id}):
        return

    rows = _process_days(job_card)
    operation = (doc.operation or "").strip().lower()
    for position, row in enumerate(rows):
        if not row.is_completed and row.process_name.strip().lower() == operation:
            for earlier in rows[:position]:
                if (not earlier.is_completed
                        and earlier.process_name.strip().lower() in BEFORE_OPERATIONS):
                    _complete(earlier)
            _complete(row)
            _set_stage(job_card, rows)
            return


def on_stock_entry_submit(doc, method=None):
    if doc.purpose != "Manufacture" or not doc.work_order:
        return
    job_card = _mes_job_card(doc.work_order)
    if not job_card:
        return
    qty, produced = frappe.db.get_value("Work Order", doc.work_order, ["qty", "produced_qty"])
    if produced < qty:
        return
    rows = _process_days(job_card)
    if not rows:
        return
    for row in rows:
        if not row.is_completed:
            _complete(row)
    _set_stage(job_card, rows, final_status="Completed")
