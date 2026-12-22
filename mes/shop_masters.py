"""MES processes are ERPNext Operations, MES machines are ERPNext Workstations.

The SQL below exposes the standard tables under the MES column names, so the
screens keep working. Record names are unchanged (process name, machine no),
so route steps and step/machine rows need no rewrite.
"""

import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields

RATE_COMPONENT = "MES Machine Rate"

# Use as: "select ... from " + OPERATIONS + " where ..."  (already aliased)
OPERATIONS = (
    "(select name, name as process_name, custom_default_days as default_days,"
    " custom_is_shop_process as is_shop_process, custom_op_type as op_type,"
    " custom_legacy_id as legacy_id from `tabOperation`) as mes_operation"
)

# Use as: "from " + WORKSTATIONS + " mc"  (the caller adds the alias)
WORKSTATIONS = (
    "(select name, name as machine_no, custom_machine_name as machine_name,"
    " workstation_type as machine_category, custom_zone as zone,"
    " custom_op_type as op_type, 1 - coalesce(disabled, 0) as is_active,"
    " custom_controller as controller, hour_rate as rate_per_hour"
    " from `tabWorkstation`)"
)


def ensure_custom_fields():
    """Runs after install and after every migrate. Safe to repeat."""
    op_type = {"fieldname": "custom_op_type", "fieldtype": "Select",
               "label": "MES Operation Type", "options": "\nTURN\nMILL"}
    legacy = {"fieldname": "custom_legacy_id", "fieldtype": "Int",
              "label": "MES Legacy ID", "read_only": 1, "no_copy": 1}
    create_custom_fields({
        "Operation": [
            {"fieldname": "custom_default_days", "fieldtype": "Int",
             "label": "MES Default Days", "insert_after": "description"},
            {"fieldname": "custom_is_shop_process", "fieldtype": "Check",
             "label": "Planned in CNC/VMC Shop", "insert_after": "custom_default_days"},
            dict(op_type, insert_after="custom_is_shop_process"),
            dict(legacy, insert_after="custom_op_type"),
        ],
        "Workstation": [
            {"fieldname": "custom_machine_name", "fieldtype": "Data",
             "label": "MES Machine Name", "insert_after": "workstation_name"},
            {"fieldname": "custom_zone", "fieldtype": "Data",
             "label": "MES Zone", "insert_after": "custom_machine_name"},
            dict(op_type, insert_after="custom_zone"),
            {"fieldname": "custom_controller", "fieldtype": "Data",
             "label": "MES Controller", "insert_after": "custom_op_type"},
            dict(legacy, insert_after="custom_controller"),
        ],
    }, update=True)


def create_operation(name, default_days=0, legacy_id=0, is_shop_process=0, op_type=None):
    doc = frappe.new_doc("Operation")
    doc.custom_default_days = default_days or 0
    doc.custom_legacy_id = legacy_id or 0
    doc.custom_is_shop_process = is_shop_process or 0
    doc.custom_op_type = op_type or None
    doc.insert(ignore_permissions=True, set_name=name)
    return doc


def _ensure(doctype, name, fieldname):
    if not frappe.db.exists(doctype, name):
        frappe.get_doc({"doctype": doctype, fieldname: name}).insert(ignore_permissions=True)


def create_workstation(machine_no, machine_name=None, machine_category=None, zone=None,
                       op_type=None, controller=None, is_active=1, legacy_id=0,
                       rate_per_hour=0):
    doc = frappe.new_doc("Workstation")
    doc.workstation_name = machine_no
    doc.production_capacity = 1
    if machine_category:
        _ensure("Workstation Type", machine_category, "workstation_type")
        doc.workstation_type = machine_category
    doc.disabled = 0 if is_active else 1
    doc.custom_machine_name = machine_name or machine_no
    doc.custom_zone = zone
    doc.custom_op_type = op_type or None
    doc.custom_controller = controller
    doc.custom_legacy_id = legacy_id or 0
    if rate_per_hour:
        _ensure("Workstation Operating Component", RATE_COMPONENT, "component_name")
        doc.append("workstation_costs",
                   {"operating_component": RATE_COMPONENT, "operating_cost": rate_per_hour})
    doc.insert(ignore_permissions=True)
    return doc


def migrate(dry_run=1):
    """One time: copy MES Process and MES Machine into Operation and Workstation.

    bench --site <site> execute mes.shop_masters.migrate
    bench --site <site> execute mes.shop_masters.migrate --kwargs "{'dry_run': 0}"

    Existing Operations get only their blank MES fields filled. Existing
    Workstations get blank MES text fields filled; their type, rate and
    disabled flag are left alone.
    """
    dry_run = int(dry_run)
    ensure_custom_fields()
    report = {}

    def run(source, target, fill, create):
        counts = report[target] = {"total": 0, "existing": 0, "new": 0, "failed": []}
        rows = frappe.db.sql("select * from `tab%s`" % source, as_dict=True)
        counts["total"] = len(rows)
        for row in rows:
            exists = frappe.db.exists(target, row.name)
            counts["existing" if exists else "new"] += 1
            if dry_run:
                continue
            frappe.db.savepoint("mes_master")
            try:
                if exists:
                    current = frappe.db.get_value(target, row.name, list(fill), as_dict=True)
                    values = {column: row.get(field) for column, field in fill.items()
                              if row.get(field) and not current.get(column)}
                    if values:
                        frappe.db.set_value(target, row.name, values, update_modified=False)
                else:
                    create(row)
            except Exception as exc:
                frappe.db.rollback(save_point="mes_master")
                counts["failed"].append((row.name, str(exc)))

    run("MES Process", "Operation",
        {"custom_default_days": "default_days", "custom_legacy_id": "legacy_id",
         "custom_is_shop_process": "is_shop_process", "custom_op_type": "op_type"},
        lambda r: create_operation(r.name, r.default_days, r.legacy_id,
                                   r.is_shop_process, r.op_type))
    run("MES Machine", "Workstation",
        {"custom_machine_name": "machine_name", "custom_zone": "zone",
         "custom_op_type": "op_type", "custom_controller": "controller",
         "custom_legacy_id": "legacy_id"},
        lambda r: create_workstation(
            r.name, r.machine_name, r.machine_category, r.zone, r.op_type,
            r.controller, r.is_active, r.legacy_id, r.rate_per_hour))

    if not dry_run:
        frappe.db.commit()
    print(report)
    return report
