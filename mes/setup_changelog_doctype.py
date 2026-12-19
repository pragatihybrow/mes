import frappe

FIELDS = [
    dict(fieldname="item_code", label="Item Code", fieldtype="Data",
         reqd=1, in_list_view=1, search_index=1),
    dict(fieldname="action_type", label="Action Type", fieldtype="Data",
         in_list_view=1, in_standard_filter=1, search_index=1),
    dict(fieldname="changed_at", label="Changed At", fieldtype="Datetime", in_list_view=1),
    dict(fieldname="changed_by", label="Changed By", fieldtype="Data", in_list_view=1),
    dict(fieldname="change_remark", label="Remark", fieldtype="Small Text"),
    dict(fieldname="old_data", label="Old Data", fieldtype="Long Text"),
    dict(fieldname="new_data", label="New Data", fieldtype="Long Text"),
    dict(fieldname="legacy_id", label="Legacy ID", fieldtype="Int", read_only=1, search_index=1),
]


def build():
    name = "MES Process Master Change Log"
    if frappe.db.exists("DocType", name):
        print(name, "already exists")
        return
    frappe.get_doc({
        "doctype": "DocType",
        "name": name,
        "module": "MES",
        "custom": 0,
        "naming_rule": "Random",
        "autoname": "hash",
        "track_changes": 0,
        "sort_field": "changed_at",
        "sort_order": "DESC",
        "fields": FIELDS,
        "permissions": [{
            "role": "System Manager",
            "read": 1, "write": 1, "create": 1, "delete": 1, "report": 1, "export": 1,
        }],
    }).insert()
    frappe.db.commit()
    print("created", name)
