"""Flags that mark a value as set by a person, so imports leave it alone.

    bench --site jms.localhost execute mes.setup_user_flags.run

Idempotent.

  MES Item Process Route Step
    times_set_by_user   cycle and load were changed in the panel
    setup_set_by_user   setup minutes were changed in the panel

  MES Item Process Machine
    set_by_user         this machine list was curated in the panel

The panel sets a flag only for the value that actually changed, so
correcting a cycle time does not also freeze the setup minutes.
The importers skip anything flagged and report how many they skipped,
so imported values keep refreshing while corrections stay put.
"""

import frappe

FIELDS = {
    "MES Item Process Route Step": [
        {"fieldname": "times_set_by_user", "fieldtype": "Check",
         "label": "Times Set By User", "default": "0",
         "description": "Cycle and load were set by a person."
                        " Imports will not overwrite them."},
        {"fieldname": "setup_set_by_user", "fieldtype": "Check",
         "label": "Setup Set By User", "default": "0",
         "description": "Setup minutes were set by a person."
                        " Imports will not overwrite them."},
    ],
    "MES Item Process Machine": [
        {"fieldname": "set_by_user", "fieldtype": "Check",
         "label": "Set By User", "default": "0",
         "description": "This machine list was curated by a person."
                        " Imports will not touch this step."},
    ],
}


def run():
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
            print("  OK    %s: added %s" % (doctype, ", ".join(added)))
        else:
            print("  OK    %s: already complete" % doctype)

    frappe.db.commit()

    print("\n  verify:")
    for doctype, fields in FIELDS.items():
        have = {df.fieldname for df in frappe.get_meta(doctype).fields}
        missing = [f["fieldname"] for f in fields if f["fieldname"] not in have]
        print("    %-34s %s" % (doctype,
              "all present" if not missing else "MISSING " + ", ".join(missing)))
    return True


def report():
    """How many values are currently protected from imports."""
    st = "`tabMES Item Process Route Step`"
    ipm = "`tabMES Item Process Machine`"
    print("  times set by user : %d" % frappe.db.sql(
        "select count(*) from " + st
        + " where coalesce(times_set_by_user, 0) = 1")[0][0])
    print("  setup set by user : %d" % frappe.db.sql(
        "select count(*) from " + st
        + " where coalesce(setup_set_by_user, 0) = 1")[0][0])
    print("  machine rows set by user : %d" % frappe.db.sql(
        "select count(*) from " + ipm
        + " where coalesce(set_by_user, 0) = 1")[0][0])
    print("  steps locked for machines: %d" % frappe.db.sql(
        "select count(distinct concat(item_code, '::', step_no)) from " + ipm
        + " where coalesce(set_by_user, 0) = 1")[0][0])
