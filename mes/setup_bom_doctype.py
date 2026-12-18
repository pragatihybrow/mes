import frappe

FIELDS = [
    dict(fieldname="bom_no", label="BOM No", fieldtype="Data",
         in_list_view=1, in_standard_filter=1, search_index=1),
    dict(fieldname="parent_code", label="Parent Code", fieldtype="Data",
         reqd=1, in_list_view=1, search_index=1),
    dict(fieldname="child_code", label="Child Code", fieldtype="Data",
         reqd=1, in_list_view=1, search_index=1),
    dict(fieldname="sr_no", label="Sr No", fieldtype="Int", in_list_view=1),
    dict(fieldname="make_buy", label="Make/Buy", fieldtype="Data", length=2),
    dict(fieldname="is_alternate", label="Is Alternate", fieldtype="Check", default="0"),
    dict(fieldname="quantity", label="Quantity", fieldtype="Float", precision="3", default="1"),
    dict(fieldname="uom", label="UOM", fieldtype="Data", default="NOS"),
    dict(fieldname="cutting_size", label="Cutting Size", fieldtype="Data"),
    dict(fieldname="legacy_id", label="Legacy ID", fieldtype="Int", read_only=1, search_index=1),
]


def build():
    if frappe.db.exists("DocType", "MES BOM Link"):
        print("MES BOM Link already exists")
        return
    frappe.get_doc({
        "doctype": "DocType",
        "name": "MES BOM Link",
        "module": "MES",
        "custom": 0,
        "naming_rule": "Expression",
        "autoname": "format:{parent_code}::{child_code}",
        "track_changes": 0,
        "fields": FIELDS,
        "permissions": [{
            "role": "System Manager",
            "read": 1, "write": 1, "create": 1, "delete": 1, "report": 1, "export": 1,
        }],
    }).insert()
    frappe.db.commit()
    print("created MES BOM Link")
