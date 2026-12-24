"""Cutting plan DocTypes. Idempotent.

    bench --site jms.localhost execute mes.setup_cutting_doctypes.run

Two tables, nothing more.

  MES Cutting Batch        one batch given to the cutting operator
  MES Cutting Batch Line   one job card in that batch, with the quantity

A batch is named for the user as material plus the date it was created,
e.g. "EN9 - 22 Dec", held in `label`. The record's own name is a plain
id nobody has to read. The user picks a batch by its label, which was
the confusing part of the old screen.

Cut size lives on the line, not the batch, so one batch can hold more
than one bar size.
"""

import frappe

BATCH = "MES Cutting Batch"
LINE = "MES Cutting Batch Line"

BATCH_FIELDS = [
    {"fieldname": "label", "fieldtype": "Data", "label": "Batch",
     "reqd": 1, "in_list_view": 1,
     "description": "What the user sees, e.g. EN9 - 22 Dec"},
    {"fieldname": "material", "fieldtype": "Data", "label": "Material",
     "in_list_view": 1},
    {"fieldname": "status", "fieldtype": "Select", "label": "Status",
     "options": "Open\nPrinted\nCancelled", "default": "Open",
     "in_list_view": 1},
    {"fieldname": "printed_on", "fieldtype": "Datetime",
     "label": "Printed On"},
    {"fieldname": "created_by_user", "fieldtype": "Data",
     "label": "Created By"},
    {"fieldname": "remarks", "fieldtype": "Small Text", "label": "Remarks"},
    {"fieldname": "lines", "fieldtype": "Table", "label": "Lines",
     "options": LINE},
]

LINE_FIELDS = [
    {"fieldname": "source_row", "fieldtype": "Data", "label": "Source Row",
     "description": "The MES Job Card Item row this line was cut from."},
    {"fieldname": "job_card_no", "fieldtype": "Data", "label": "Job Card",
     "reqd": 1, "in_list_view": 1},
    {"fieldname": "item_code", "fieldtype": "Data", "label": "Item Code",
     "in_list_view": 1},
    {"fieldname": "part", "fieldtype": "Data", "label": "Part"},
    {"fieldname": "material", "fieldtype": "Data", "label": "Material"},
    {"fieldname": "cut_size", "fieldtype": "Data", "label": "Cut Size",
     "in_list_view": 1},
    {"fieldname": "qty", "fieldtype": "Int", "label": "Qty Given",
     "in_list_view": 1},
]


def _make(name, fields, istable=0, autoname=None, title_field=None):
    if frappe.db.exists("DocType", name):
        doc = frappe.get_doc("DocType", name)
        have = {df.fieldname for df in doc.fields}
        added = [f["fieldname"] for f in fields
                 if f["fieldname"] not in have]
        for spec in fields:
            if spec["fieldname"] not in have:
                doc.append("fields", spec)
        if added:
            doc.save()
            print("  OK    %s: added %s" % (name, ", ".join(added)))
        else:
            print("  OK    %s: already complete" % name)
        return

    payload = {
        "doctype": "DocType", "name": name, "module": "MES",
        "custom": 0, "istable": istable, "editable_grid": 1,
        "fields": fields,
    }
    if autoname:
        payload["autoname"] = autoname
    if title_field:
        payload["title_field"] = title_field
    if not istable:
        payload["permissions"] = [{
            "role": "System Manager", "read": 1, "write": 1,
            "create": 1, "delete": 1,
        }]
    frappe.get_doc(payload).insert(ignore_permissions=True)
    print("  OK    %s created with %d fields" % (name, len(fields)))


def run():
    _make(LINE, LINE_FIELDS, istable=1)
    _make(BATCH, BATCH_FIELDS, istable=0,
          autoname="format:CUT-{YY}-{#####}", title_field="label")
    frappe.db.commit()

    print("\n  verify:")
    for name in (BATCH, LINE):
        have = [df.fieldname for df in frappe.get_meta(name).fields]
        print("    %-24s %d fields: %s" % (name, len(have), ", ".join(have)))
    return True
