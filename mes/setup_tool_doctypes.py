"""Create the tool masters for CNC/VMC shop planning. Idempotent.

    bench --site jms.localhost execute mes.setup_tool_doctypes.run

  MES Tool                one row per tool item
  MES Item Process Tool   which tools a route step needs

The second is keyed by item code, step number and line number. Rows sharing
a line number are alternatives: any one of them satisfies the line, which is
what the shop planning prototype means by "or" inside a line.

qty_per_piece is tool life consumed to make ONE piece. The total for a job
card is that figure times the job card quantity, worked out wherever the job
is planned. Process Master has no quantity of its own, so it stores the
per-piece value only.
"""

import frappe

MODULE = "MES"

TOOL = {
    "doctype": "DocType",
    "name": "MES Tool",
    "module": MODULE,
    "custom": 0,
    "autoname": "field:tool_code",
    "naming_rule": "By fieldname",
    "title_field": "tool_name",
    "fields": [
        {"fieldname": "tool_code", "fieldtype": "Data", "label": "Tool Code",
         "reqd": 1, "unique": 1, "in_list_view": 1},
        {"fieldname": "tool_name", "fieldtype": "Data", "label": "Tool Name",
         "reqd": 1, "in_list_view": 1},
        {"fieldname": "uid_prefix", "fieldtype": "Data", "label": "UID Prefix",
         "in_list_view": 1},
        {"fieldname": "is_active", "fieldtype": "Check", "label": "Active",
         "default": "1", "in_list_view": 1},
        {"fieldname": "created_from_step", "fieldtype": "Check",
         "label": "Added from a route step", "default": "0", "read_only": 1,
         "description": "Set when the tool was typed in on Process Master "
                        "rather than imported from the tool master."},
        {"fieldname": "legacy_id", "fieldtype": "Int", "label": "Legacy ID",
         "read_only": 1},
    ],
    "permissions": [{"role": "System Manager", "read": 1, "write": 1,
                     "create": 1, "delete": 1}],
}

ITEM_PROCESS_TOOL = {
    "doctype": "DocType",
    "name": "MES Item Process Tool",
    "module": MODULE,
    "custom": 0,
    "autoname": "format:{item_code}::{step_no}::{line_no}::{tool}",
    "naming_rule": "Expression",
    "fields": [
        {"fieldname": "item_code", "fieldtype": "Link", "label": "Item",
         "options": "MES Item", "reqd": 1, "in_list_view": 1},
        {"fieldname": "step_no", "fieldtype": "Int", "label": "Step No",
         "reqd": 1, "in_list_view": 1},
        {"fieldname": "process_name", "fieldtype": "Data", "label": "Process",
         "in_list_view": 1},
        {"fieldname": "line_no", "fieldtype": "Int", "label": "Line No",
         "reqd": 1, "in_list_view": 1,
         "description": "Rows sharing a line number are alternatives."},
        {"fieldname": "tool", "fieldtype": "Link", "label": "Tool",
         "options": "MES Tool", "reqd": 1, "in_list_view": 1},
        {"fieldname": "qty_per_piece", "fieldtype": "Float",
         "label": "Tool life per piece", "precision": "3",
         "description": "Consumed to make one piece. Times the job card "
                        "quantity gives the total."},
        {"fieldname": "uom", "fieldtype": "Data", "label": "UOM"},
    ],
    "permissions": [{"role": "System Manager", "read": 1, "write": 1,
                     "create": 1, "delete": 1}],
}


def _ensure(spec):
    name = spec["name"]
    if frappe.db.exists("DocType", name):
        doc = frappe.get_doc("DocType", name)
        have = {df.fieldname for df in doc.fields}
        added = [f["fieldname"] for f in spec["fields"]
                 if f["fieldname"] not in have]
        for field in spec["fields"]:
            if field["fieldname"] not in have:
                doc.append("fields", field)
        if added:
            doc.save()
            print("  OK    %s: added %s" % (name, ", ".join(added)))
        else:
            print("  OK    %s: already complete" % name)
        return
    frappe.get_doc(spec).insert()
    print("  OK    %s: created with %d fields" % (name, len(spec["fields"])))


def run():
    _ensure(TOOL)
    _ensure(ITEM_PROCESS_TOOL)
    frappe.db.commit()
    print("\n  verify:")
    for name in ("MES Tool", "MES Item Process Tool"):
        print("    %-26s %d fields, %d rows" % (
            name, len(frappe.get_meta(name).fields), frappe.db.count(name)))
    return True
