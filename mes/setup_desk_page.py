import frappe


def build():
    if frappe.db.exists("Page", "mes"):
        print("Page 'mes' already exists")
        return
    frappe.get_doc({
        "doctype": "Page",
        "name": "mes",
        "page_name": "mes",
        "title": "MES",
        "module": "MES",
        "standard": "Yes",
        "roles": [{"role": "System Manager"}],
    }).insert(ignore_permissions=True)
    frappe.db.commit()
    print("created Page 'mes'")
