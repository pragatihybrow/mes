"""An MES job card is an ERPNext Work Order.

Planned days, dates and vendor live on Work Order Operation. Drawing, Raw Material,
Quality Check and Store are stages, stored on the Work Order itself.
Cancelling an ERPNext Job Card or stock entry does not move the MES stage back.
"""

import frappe
from frappe import _
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields
from frappe.utils import cint, date_diff, now, today

from mes.bom_master import current_bom
from mes.job_card_store import PROCESS_DAYS, STAGES

BEFORE_OPERATIONS = ("Drawing", "Raw Material")

# job card data key -> Work Order field custom_mes_<key>
HEADER_KEYS = (
    "job_card_no", "so_no", "customer_name", "parent_code", "job_card_date",
    "cutting_size", "assembly_name", "work_order_no", "so_date", "erp_status",
    "item_name", "material", "size", "part", "dia", "length", "so_qty",
    "advance_stock",
)


def ensure_custom_fields():
    fields, after = [], "production_item"
    for key, fieldtype, label in (
            ("job_card_no", "Data", "MES Job Card No"),
            ("so_no", "Data", "MES SO No"),
            ("customer_name", "Data", "MES Customer"),
            ("parent_code", "Data", "MES Parent Item"),
            ("job_card_date", "Date", "MES Job Card Date"),
            ("cutting_size", "Data", "Cutting Size")):
        fieldname = "custom_mes_" + key
        fields.append({"fieldname": fieldname, "fieldtype": fieldtype,
                       "label": label, "insert_after": after, "no_copy": 1,
                       "allow_on_submit": 1,
                       "search_index": int(key == "job_card_no")})
        after = fieldname
    create_custom_fields({"Work Order": fields}, update=True)


def work_order_for(job_card_no, item_id=None):
    filters = {"custom_mes_job_card_no": job_card_no, "docstatus": ("<", 2)}
    if item_id:
        filters["custom_mes_item_id"] = item_id
    return frappe.db.get_value("Work Order", filters)


def next_item_id():
    """The Data View grid needs a positive integer id per row."""
    used = frappe.db.sql(
        "select coalesce(max(custom_mes_item_id), 0) from `tabWork Order`")[0][0]
    if frappe.db.table_exists("MES Job Card Item"):
        old = frappe.db.sql(
            "select coalesce(max(legacy_id), 0) from `tabMES Job Card Item`")[0][0]
        used = max(cint(used), cint(old))
    return cint(used) + 1


def _key(name):
    return " ".join((name or "").split()).lower()


def create_work_order(data, route, days, item_id=None):
    """Create a draft Work Order for one job card row.

    data: job card values (see HEADER_KEYS) plus child_code, qty, delivery_date.
    route: process names in order. days: planned days, same length as route.
    """
    job_card_no = data["job_card_no"]
    if cint(data.get("qty")) <= 0:
        frappe.throw(_("Job card {0} has no quantity.").format(job_card_no))

    bom = current_bom(data["child_code"])
    if not bom:
        frappe.throw(_("{0} has no submitted default BOM.").format(data["child_code"]))
    company, with_operations = frappe.db.get_value(
        "BOM", bom, ["company", "with_operations"])
    if not with_operations:
        frappe.throw(_("BOM {0} has no operations.").format(bom))
    wip, finished = frappe.db.get_value(
        "Company", company, ["default_wip_warehouse", "default_fg_warehouse"])
    if not wip or not finished:
        frappe.throw(_("Set the default WIP and Finished Goods warehouses on Company {0}.")
                     .format(company))

    doc = frappe.new_doc("Work Order")
    doc.company = company
    doc.production_item = data["child_code"]
    doc.bom_no = bom
    doc.qty = cint(data["qty"])
    # Sub-assemblies have their own job cards, so do not pull in their operations.
    doc.use_multi_level_bom = 0
    doc.wip_warehouse = wip
    doc.fg_warehouse = finished
    doc.expected_delivery_date = data.get("delivery_date")
    for key in HEADER_KEYS:
        doc.set("custom_mes_" + key, data.get(key))
    doc.custom_mes_item_id = item_id or next_item_id()
    doc.custom_mes_final_status = "Pending"
    doc.custom_mes_total_days = sum(cint(d) for d in days)
    doc.custom_mes_wip_status = route[0] if route else None
    doc.get_items_and_operations_from_bom()

    planned = {}
    for name, day in zip(route, days):
        planned.setdefault(_key(name), []).append(cint(day))
    for stage, process_name, _position in STAGES:
        values = planned.get(_key(process_name))
        doc.set("custom_mes_{0}_required".format(stage), 1 if values else 0)
        if values:
            doc.set("custom_mes_{0}_days".format(stage), values[0])
    for op in doc.operations:
        values = planned.get(_key(op.operation))
        if values:
            op.custom_mes_days = values.pop(0)
    if route:
        first = next((s for s, p, _n in STAGES if _key(p) == _key(route[0])), None)
        if first:
            doc.set("custom_mes_{0}_in_time".format(first), now())

    doc.insert(ignore_permissions=True)
    return doc


def process_rows(work_order):
    return frappe.db.sql(
        "select * from " + PROCESS_DAYS + " where job_card = %s order by seq",
        (work_order,), as_dict=True)


def set_row(work_order, row, values):
    """Write process day values back to the stage fields or the operation row."""
    if "::" in row.name:
        stage = row.name.split("::")[1]
        frappe.db.set_value("Work Order", work_order, {
            "custom_mes_{0}_{1}".format(stage, k): v for k, v in values.items()})
    else:
        frappe.db.set_value("Work Order Operation", row.name, {
            "custom_mes_" + k: v for k, v in values.items()})
    row.update(values)


def _complete(work_order, row):
    values = {"is_completed": 1, "out_time": now(), "end_date": today()}
    if row.in_time:
        values["actual_days"] = max(date_diff(today(), row.in_time), 0)
    else:
        values["in_time"] = now()
    set_row(work_order, row, values)


def _set_stage(work_order, rows, final_status=None):
    """The current stage is the first one not completed."""
    pending = next((row for row in rows if not row.is_completed), None)
    if pending and not pending.in_time:
        set_row(work_order, pending, {"in_time": now()})
    values = {"custom_mes_wip_status": (pending or rows[-1]).process_name}
    if final_status:
        values["custom_mes_final_status"] = final_status
    frappe.db.set_value("Work Order", work_order, values)


def _is_mes(work_order):
    return work_order and frappe.db.get_value(
        "Work Order", work_order, "custom_mes_job_card_no")


def on_job_card_submit(doc, method=None):
    if not _is_mes(doc.work_order):
        return
    # A batch-split operation has several Job Cards; wait for the last one.
    if frappe.db.exists("Job Card", {"work_order": doc.work_order, "docstatus": 0,
                                     "operation_id": doc.operation_id}):
        return

    rows = process_rows(doc.work_order)
    for position, row in enumerate(rows):
        if row.name == doc.operation_id and not row.is_completed:
            for earlier in rows[:position]:
                if not earlier.is_completed and earlier.process_name in BEFORE_OPERATIONS:
                    _complete(doc.work_order, earlier)
            _complete(doc.work_order, row)
            _set_stage(doc.work_order, rows)
            return


def on_stock_entry_submit(doc, method=None):
    if doc.purpose != "Manufacture" or not _is_mes(doc.work_order):
        return
    qty, produced = frappe.db.get_value(
        "Work Order", doc.work_order, ["qty", "produced_qty"])
    if produced < qty:
        return
    rows = process_rows(doc.work_order)
    if not rows:
        return
    for row in rows:
        if not row.is_completed:
            _complete(doc.work_order, row)
    _set_stage(doc.work_order, rows, final_status="Completed")
