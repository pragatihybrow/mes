import frappe

FIELDS = [
    dict(fieldname="review_token", label="Review Token", fieldtype="Data",
         reqd=1, search_index=1, in_standard_filter=1),
    dict(fieldname="job_card_no", label="Job Card No", fieldtype="Data",
         reqd=1, in_list_view=1, search_index=1),
    dict(fieldname="so_no", label="SO No", fieldtype="Data"),
    dict(fieldname="customer_name", label="Customer", fieldtype="Data"),
    dict(fieldname="bom_no", label="BOM No", fieldtype="Data", search_index=1),
    dict(fieldname="parent_code", label="Parent Code", fieldtype="Data"),
    dict(fieldname="child_code", label="Child Code", fieldtype="Data",
         in_list_view=1, search_index=1),
    dict(fieldname="item_name", label="Item Name", fieldtype="Small Text"),
    dict(fieldname="source_file", label="Source File", fieldtype="Data"),
    dict(fieldname="uploaded_processes", label="Uploaded Processes", fieldtype="JSON"),
    dict(fieldname="master_processes", label="Master Processes", fieldtype="JSON"),
    dict(fieldname="route_signature", label="Route Signature", fieldtype="Data",
         search_index=1),
    dict(fieldname="review_status", label="Review Status", fieldtype="Data",
         reqd=1, in_list_view=1, in_standard_filter=1, search_index=1),
    dict(fieldname="review_decision", label="Review Decision", fieldtype="Data",
         in_list_view=1),
    dict(fieldname="review_remark", label="Review Remark", fieldtype="Text"),
    dict(fieldname="is_resolved", label="Resolved", fieldtype="Check",
         default="0", in_list_view=1, in_standard_filter=1),
    dict(fieldname="reviewed_by", label="Reviewed By", fieldtype="Data"),
    dict(fieldname="reviewed_at", label="Reviewed At", fieldtype="Datetime"),
    dict(fieldname="preview_payload", label="Preview Payload", fieldtype="JSON"),
    dict(fieldname="legacy_id", label="Legacy ID", fieldtype="Int",
         read_only=1, search_index=1),
]


def build():
    name = "MES Job Card Upload Review"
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
        "sort_field": "creation",
        "sort_order": "DESC",
        "fields": FIELDS,
        "permissions": [{
            "role": "System Manager",
            "read": 1, "write": 1, "create": 1, "delete": 1, "report": 1, "export": 1,
        }],
    }).insert()
    frappe.db.commit()
    print("created", name)
