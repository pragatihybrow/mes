"""The one place MES reads and writes items. MES uses the standard ERPNext Item.

MES field          Item field
item_code          name
item_description   item_name
item_type          custom_mes_item_type
make_default       custom_make_default
material           custom_material
size               custom_size
part_name          custom_part_name
"""

import frappe
from frappe import _
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields

DEFAULT_ITEM_TYPE = "PART"
NAME_LENGTH = 140  # Item.item_name is a Data field

# Read-only view of Item under the MES column names, for joins:
#   "left join " + ITEMS + " i on i.item_code = bl.child_code"
ITEMS = (
    "(select name as item_code, item_name as item_description,"
    " coalesce(nullif(custom_mes_item_type, ''), '" + DEFAULT_ITEM_TYPE + "') as item_type,"
    " custom_make_default as make_default, custom_material as material,"
    " custom_size as size, custom_part_name as part_name,"
    " custom_cut_size as cut_size, custom_material_source as material_source"
    " from `tabItem`)"
)

# MES field -> custom field on Item
EXTRA_FIELDS = {
    "item_type": "custom_mes_item_type",
    "make_default": "custom_make_default",
    "material": "custom_material",
    "size": "custom_size",
    "part_name": "custom_part_name",
    "cut_size": "custom_cut_size",
    "material_source": "custom_material_source",
}


def ensure_custom_fields():
    """Runs after install and after every migrate. Safe to repeat."""
    create_custom_fields({"Item": [
        {"fieldname": "custom_mes_section", "fieldtype": "Section Break",
         "label": "MES", "insert_after": "description", "collapsible": 1},
        {"fieldname": "custom_mes_item_type", "fieldtype": "Select",
         "label": "MES Item Type", "options": "\nPART\nASSEMBLY\nRAW_MATERIAL",
         "insert_after": "custom_mes_section"},
        {"fieldname": "custom_make_default", "fieldtype": "Select",
         "label": "MES Make Default", "options": "\nA\nI",
         "insert_after": "custom_mes_item_type"},
        {"fieldname": "custom_material", "fieldtype": "Data",
         "label": "MES Material", "insert_after": "custom_make_default"},
        {"fieldname": "custom_size", "fieldtype": "Data",
         "label": "MES Size", "insert_after": "custom_material"},
        {"fieldname": "custom_part_name", "fieldtype": "Data",
         "label": "MES Part Name", "insert_after": "custom_size"},
        {"fieldname": "custom_cut_size", "fieldtype": "Data",
         "label": "MES Cut Size", "insert_after": "custom_part_name"},
        {"fieldname": "custom_material_source", "fieldtype": "Data", "read_only": 1,
         "label": "MES Material Source", "insert_after": "custom_cut_size"},
    ]}, update=True)


def get_item(item_code, for_update=False):
    """The item as a dict with MES field names, or None."""
    row = frappe.db.get_value(
        "Item", item_code,
        ["name", "item_name"] + list(EXTRA_FIELDS.values()),
        as_dict=True, for_update=for_update,
    )
    if not row:
        return None
    item = frappe._dict(item_code=row.name, item_description=row.item_name)
    for mes_field, column in EXTRA_FIELDS.items():
        item[mes_field] = row.get(column) or None
    item.item_type = item.item_type or DEFAULT_ITEM_TYPE
    return item


def _default(fieldname, label):
    value = frappe.db.get_single_value("Stock Settings", fieldname)
    if not value:
        frappe.throw(_("Set {0} in Stock Settings before creating items from MES.").format(label))
    return value


def create_item(item_code, item_description=None, **extra):
    description = (item_description or item_code).strip()
    doc = frappe.new_doc("Item")
    doc.item_code = item_code
    doc.item_name = description[:NAME_LENGTH]
    doc.description = description
    doc.item_group = _default("item_group", "Default Item Group")
    doc.stock_uom = _default("stock_uom", "Default Stock UOM")
    for mes_field, column in EXTRA_FIELDS.items():
        doc.set(column, extra.get(mes_field) or None)
    doc.insert(ignore_permissions=True)

    if doc.name != item_code:
        # Happens when Items are named by series. MES links items by code.
        frappe.throw(_("Item was named {0} instead of {1}. Set Item Naming By to Item Code.")
                     .format(doc.name, item_code))
    return doc


def update_item(item_code, item_description=None, **extra):
    doc = frappe.get_doc("Item", item_code)
    description = (item_description or "").strip()
    # Leave item_name alone when the screen sends it back unchanged or blank.
    if description and description != doc.item_name:
        if len(description) > NAME_LENGTH:
            frappe.throw(_("Description cannot be longer than {0} characters.").format(NAME_LENGTH))
        doc.item_name = description
    for mes_field, column in EXTRA_FIELDS.items():
        doc.set(column, extra.get(mes_field) or None)
    doc.save(ignore_permissions=True)
    return doc


def migrate_mes_items(dry_run=1):
    """One time: copy MES Item data onto Item.

    bench --site <site> execute mes.item_master.migrate_mes_items
    bench --site <site> execute mes.item_master.migrate_mes_items --kwargs "{'dry_run': 0}"

    Existing Items keep their values; only blank MES fields are filled.
    Missing Items are created.
    """
    dry_run = int(dry_run)
    ensure_custom_fields()
    columns = ["item_code", "item_description"] + [
        f for f in EXTRA_FIELDS if frappe.db.has_column("MES Item", f)]
    rows = frappe.db.sql(
        "select " + ", ".join(columns) + " from `tabMES Item`", as_dict=True)

    report = {"total": len(rows), "filled": 0, "unchanged": 0, "to_create": 0,
              "created": 0, "failed": []}

    for index, row in enumerate(rows, 1):
        current = frappe.db.get_value(
            "Item", row.item_code, list(EXTRA_FIELDS.values()), as_dict=True)
        if current:
            values = {column: row.get(mes_field)
                      for mes_field, column in EXTRA_FIELDS.items()
                      if row.get(mes_field) and not current.get(column)}
            report["filled" if values else "unchanged"] += 1
            if values and not dry_run:
                frappe.db.set_value("Item", row.item_code, values, update_modified=False)
        else:
            report["to_create"] += 1
            if not dry_run:
                frappe.db.savepoint("mes_item")
                try:
                    create_item(row.item_code, row.item_description,
                                **{f: row.get(f) for f in EXTRA_FIELDS})
                    report["created"] += 1
                except Exception as exc:
                    frappe.db.rollback(save_point="mes_item")
                    report["failed"].append((row.item_code, str(exc)))

        if not dry_run and index % 500 == 0:
            frappe.db.commit()

    if not dry_run:
        frappe.db.commit()

    print({k: v for k, v in report.items() if k != "failed"})
    print("failed:", len(report["failed"]), report["failed"][:20])
    return report