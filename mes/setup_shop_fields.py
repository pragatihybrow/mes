"""Add the CNC/VMC shop fields to the existing masters. Idempotent.

    bench --site jms.localhost execute mes.setup_shop_fields.run

Adds, and nothing else:

  MES Process
    is_shop_process   Check   this process is planned in the CNC/VMC shop
    op_type           Select  TURN or MILL, blank when not applicable

  MES Item Process Route Step
    cycle_seconds        Int  standard time for ONE piece
    load_unload_seconds  Int  standard load and unload for ONE piece

These are master values: the agreed standard per piece, not an average of
past runs. OEE entries stay where they are and are only ever a hint when
filling these in.
"""

import frappe

FIELDS = {
    "MES Process": [
        {"fieldname": "shop_section", "fieldtype": "Section Break",
         "label": "CNC / VMC Shop"},
        {"fieldname": "is_shop_process", "fieldtype": "Check",
         "label": "Planned in CNC/VMC Shop", "default": "0",
         "description": "Only these steps get the shop panel in Process Master."},
        {"fieldname": "op_type", "fieldtype": "Select",
         "label": "Operation Type", "options": "\nTURN\nMILL"},
    ],
    "MES Item Process Route Step": [
        {"fieldname": "cycle_seconds", "fieldtype": "Int",
         "label": "Cycle Time (sec/piece)",
         "description": "Standard time to make one piece."},
        {"fieldname": "load_unload_seconds", "fieldtype": "Int",
         "label": "Load/Unload (sec/piece)",
         "description": "Standard load and unload time for one piece."},
    ],
}


def run():
    changed = []

    for doctype, fields in FIELDS.items():
        doc = frappe.get_doc("DocType", doctype)
        have = {df.fieldname for df in doc.fields}
        added = []

        for spec in fields:
            if spec["fieldname"] in have:
                continue
            doc.append("fields", spec)
            added.append(spec["fieldname"])

        if added:
            doc.save()
            changed.append((doctype, added))
            print("  OK    %s: added %s" % (doctype, ", ".join(added)))
        else:
            print("  OK    %s: already has all %d fields"
                  % (doctype, len(fields)))

    if changed:
        frappe.db.commit()

    print("\n  verify:")
    for doctype, fields in FIELDS.items():
        meta = frappe.get_meta(doctype)
        have = {df.fieldname for df in meta.fields}
        missing = [f["fieldname"] for f in fields if f["fieldname"] not in have]
        print("    %-34s %s" % (doctype,
              "all present" if not missing else "MISSING " + ", ".join(missing)))

    print("\n  counts:")
    print("    processes marked as shop: %d of %d" % (
        frappe.db.count("MES Process", {"is_shop_process": 1}),
        frappe.db.count("MES Process")))
    print("    route steps with a cycle time: %d of %d" % (
        frappe.db.sql("select count(*) from `tabMES Item Process Route Step`"
                      " where coalesce(cycle_seconds, 0) > 0")[0][0],
        frappe.db.count("MES Item Process Route Step")))
    return True


@frappe.whitelist()
def mark_shop_processes(names=None):
    """Tick is_shop_process for the named processes. Comma separated.

      bench --site jms.localhost execute mes.setup_shop_fields.mark_shop_processes \
        --kwargs "{'names':'CNC Machining,CNC Machining 1st Side'}"

    With no names, lists the 65 processes so you can pick.
    """
    if not names:
        print("  processes (tick the CNC/VMC ones by passing names):\n")
        for r in frappe.db.sql(
                "select process_name, coalesce(is_shop_process, 0) as shop"
                " from `tabMES Process` order by process_name", as_dict=True):
            print("    [%s] %s" % ("x" if r["shop"] else " ", r["process_name"]))
        return

    wanted = [n.strip() for n in names.split(",") if n.strip()]
    found, missing = [], []
    for name in wanted:
        rows = frappe.db.sql(
            "select name from `tabMES Process` where process_name = %s",
            (name,), as_dict=True)
        if rows:
            frappe.db.set_value("MES Process", rows[0]["name"],
                                "is_shop_process", 1)
            found.append(name)
        else:
            missing.append(name)

    frappe.db.commit()
    print("  marked %d: %s" % (len(found), ", ".join(found)))
    if missing:
        print("  NOT FOUND: " + ", ".join(missing))
    return True
