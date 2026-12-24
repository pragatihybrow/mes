"""Add the life unit fields to MES Tool. Idempotent.

    bench --site jms.localhost execute mes.setup_tool_uom_fields.run

  uom         METER or MINUTE. The unit the arithmetic uses.
  life_unit   The label a person sees, which may say "Minute / Corner"
              for an indexable insert whose life is per cutting corner.

Both come from the TOOL MASTER sheet, columns L and M.
"""

import frappe

FIELDS = {
    "MES Tool": [
        {"fieldname": "uom", "fieldtype": "Select", "label": "Life UOM",
         "options": "\nMETER\nMINUTE", "in_list_view": 1,
         "description": "The unit tool life is counted in."},
        {"fieldname": "life_unit", "fieldtype": "Data", "label": "Life Unit",
         "description": "As written in the tool master sheet,"
                        " e.g. Minute / Corner for an indexable insert."},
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

    have = {df.fieldname for df in frappe.get_meta("MES Tool").fields}
    missing = [f["fieldname"] for f in FIELDS["MES Tool"]
               if f["fieldname"] not in have]
    print("\n  verify: %s" % ("all present" if not missing
                              else "MISSING " + ", ".join(missing)))
    return True
