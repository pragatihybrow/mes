"""Add cut_size to MES Item. Idempotent.

    bench --site jms.localhost execute mes.setup_item_cut_size.run

The process master already carries material and size. It has no cut
size, which the cutting plan needs, so that one field is added here.
"""

import frappe

FIELDS = [
    {"fieldname": "cut_size", "fieldtype": "Data", "label": "Cut Size",
     "in_list_view": 1,
     "description": "Bar length to cut per piece, from the job card"
                    " history. Blank until someone sets it."},
    {"fieldname": "material_source", "fieldtype": "Data",
     "label": "Material Source", "read_only": 1,
     "description": "Which job card the material and cut size came from."},
]


def run():
    doc = frappe.get_doc("DocType", "MES Item")
    have = {df.fieldname for df in doc.fields}
    added = []
    for spec in FIELDS:
        if spec["fieldname"] in have:
            continue
        doc.append("fields", spec)
        added.append(spec["fieldname"])
    if added:
        doc.save()
        print("  OK    MES Item: added %s" % ", ".join(added))
    else:
        print("  OK    MES Item: already complete")
    frappe.db.commit()

    have = {df.fieldname for df in frappe.get_meta("MES Item").fields}
    missing = [f["fieldname"] for f in FIELDS if f["fieldname"] not in have]
    print("\n  verify: %s" % ("all present" if not missing
                              else "MISSING " + ", ".join(missing)))
    return True
