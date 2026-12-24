"""Cut size and material source now live on the ERPNext Item. Idempotent.

    bench --site jms.localhost execute mes.setup_item_cut_size.run

bench migrate already creates these fields; this stays for the old command.
"""

import frappe

from mes.item_master import ensure_custom_fields


def run():
    ensure_custom_fields()
    frappe.db.commit()
    print("  OK    Item: custom_cut_size and custom_material_source present")
    return True
