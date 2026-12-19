"""Create the machine masters for CNC/VMC shop planning. Idempotent.

    bench --site jms.localhost execute mes.setup_machine_doctypes.run

  MES Machine                one row per physical machine
  MES Item Process Machine   which machines may run a given route step

The second is keyed by item_code plus step_no, not by the step row's name,
because the guarded route writer can replace step rows and a name key would
orphan. This is also what the shop planning notes specify.
"""

import frappe

MODULE = "MES"

MACHINE = {
    "doctype": "DocType",
    "name": "MES Machine",
    "module": MODULE,
    "custom": 0,
    "autoname": "field:machine_no",
    "naming_rule": "By fieldname",
    "title_field": "machine_no",
    "fields": [
        {"fieldname": "machine_no", "fieldtype": "Data", "label": "Machine No",
         "reqd": 1, "unique": 1, "in_list_view": 1},
        {"fieldname": "machine_name", "fieldtype": "Data",
         "label": "Machine Name", "in_list_view": 1},
        {"fieldname": "machine_category", "fieldtype": "Data",
         "label": "Category", "in_list_view": 1},
        {"fieldname": "zone", "fieldtype": "Data", "label": "Zone",
         "in_list_view": 1},
        {"fieldname": "op_type", "fieldtype": "Select", "label": "Operation Type",
         "options": "\nTURN\nMILL"},
        {"fieldname": "is_active", "fieldtype": "Check", "label": "Active",
         "default": "1"},
        {"fieldname": "legacy_id", "fieldtype": "Int", "label": "Legacy ID",
         "read_only": 1},
    ],
    "permissions": [{"role": "System Manager", "read": 1, "write": 1,
                     "create": 1, "delete": 1}],
}

ITEM_PROCESS_MACHINE = {
    "doctype": "DocType",
    "name": "MES Item Process Machine",
    "module": MODULE,
    "custom": 0,
    "autoname": "format:{item_code}::{step_no}::{machine}",
    "naming_rule": "Expression",
    "fields": [
        {"fieldname": "item_code", "fieldtype": "Link", "label": "Item",
         "options": "MES Item", "reqd": 1, "in_list_view": 1},
        {"fieldname": "step_no", "fieldtype": "Int", "label": "Step No",
         "reqd": 1, "in_list_view": 1},
        {"fieldname": "process_name", "fieldtype": "Data", "label": "Process",
         "in_list_view": 1},
        {"fieldname": "machine", "fieldtype": "Link", "label": "Machine",
         "options": "MES Machine", "reqd": 1, "in_list_view": 1},
        {"fieldname": "is_main", "fieldtype": "Check", "label": "Main Machine",
         "default": "0", "in_list_view": 1,
         "description": "The first machine this step ever ran on. "
                        "Everything else is an alternate."},
        {"fieldname": "cycle_seconds", "fieldtype": "Int",
         "label": "Cycle Override (sec/piece)",
         "description": "Master value. 0 means use the step's standard time."},
        {"fieldname": "observed_section", "fieldtype": "Section Break",
         "label": "Observed, from OEE history"},
        {"fieldname": "observed_cycle_seconds", "fieldtype": "Int",
         "label": "Measured Cycle (sec/piece)", "read_only": 1},
        {"fieldname": "observed_load_seconds", "fieldtype": "Int",
         "label": "Measured Load/Unload (sec/piece)", "read_only": 1},
        {"fieldname": "observed_runs", "fieldtype": "Int",
         "label": "Runs Measured", "read_only": 1},
        {"fieldname": "first_run", "fieldtype": "Date", "label": "First Run",
         "read_only": 1},
        {"fieldname": "last_run", "fieldtype": "Date", "label": "Last Run",
         "read_only": 1},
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
    _ensure(MACHINE)
    _ensure(ITEM_PROCESS_MACHINE)
    frappe.db.commit()

    print("\n  verify:")
    for name in ("MES Machine", "MES Item Process Machine"):
        meta = frappe.get_meta(name)
        print("    %-30s %d fields, %d rows" % (
            name, len(meta.fields), frappe.db.count(name)))
    return True
