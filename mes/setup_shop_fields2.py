"""Add the remaining shop planning fields. Idempotent.

    bench --site jms.localhost execute mes.setup_shop_fields2.run

From the CNC/VMC shop planning prototype:

  MES Item Process Route Step
    plan_with                Standard or Actual average
    setup_minutes            setup time for the operation, not per piece
    inspection_every_pcs     inspect every N pieces
    inspection_every_min     or every N minutes
    tool_change_every_pcs    change the tool every N pieces
    tool_change_every_min    or every N minutes
    fixture                  fixture code used on this operation

  MES Machine
    controller               Fanuc, Siemens, Mitsubishi and so on
    rate_per_hour            machine rate, Rs per hour

Everything here is a master value a person sets. Nothing is derived.
"""

import frappe

FIELDS = {
    "MES Item Process Route Step": [
        {"fieldname": "shop_plan_section", "fieldtype": "Section Break",
         "label": "CNC / VMC Shop Planning"},
        {"fieldname": "plan_with", "fieldtype": "Select", "label": "Plan With",
         "options": "Standard\nActual average", "default": "Standard",
         "description": "Which time the planner should use for this step."},
        {"fieldname": "setup_minutes", "fieldtype": "Int",
         "label": "Setup (min)",
         "description": "Once per batch, not per piece."},
        {"fieldname": "inspection_every_pcs", "fieldtype": "Int",
         "label": "Inspect every (pcs)"},
        {"fieldname": "inspection_every_min", "fieldtype": "Int",
         "label": "Inspect every (min)"},
        {"fieldname": "tool_change_every_pcs", "fieldtype": "Int",
         "label": "Tool change every (pcs)"},
        {"fieldname": "tool_change_every_min", "fieldtype": "Int",
         "label": "Tool change every (min)"},
        {"fieldname": "fixture", "fieldtype": "Data", "label": "Fixture"},
    ],
    "MES Machine": [
        {"fieldname": "controller", "fieldtype": "Data", "label": "Controller",
         "in_list_view": 1},
        {"fieldname": "rate_per_hour", "fieldtype": "Float",
         "label": "Rate (Rs/h)", "precision": "2"},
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
