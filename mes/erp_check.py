"""What ERPNext already has on this site. Read only.

    bench --site jms.localhost execute mes.erp_check.run
"""

import frappe


def _count(doctype):
    try:
        return frappe.db.count(doctype)
    except Exception as exc:
        return "n/a (%s)" % type(exc).__name__


def run():
    print("  installed apps: %s" % ", ".join(frappe.get_installed_apps()))
    print("")

    for dt in ("Company", "Warehouse", "UOM", "Item", "Operation",
               "Workstation", "Routing", "BOM", "Work Order", "Job Card",
               "Job Card Time Log"):
        print("  %-20s %s" % (dt, _count(dt)))

    print("")
    companies = frappe.get_all("Company",
                               fields=["name", "abbr", "default_currency"])
    if not companies:
        print("  NO COMPANY. ERPNext setup has not been run on this site,")
        print("  so nothing can be created until it is.")
        return
    for c in companies:
        print("  company: %s (%s, %s)"
              % (c["name"], c["abbr"], c["default_currency"]))

    wh = frappe.get_all("Warehouse",
                        filters={"is_group": 0},
                        fields=["name", "company"], limit=8)
    print("\n  warehouses (non group):")
    for w in wh:
        print("      %s   [%s]" % (w["name"], w["company"]))
    if not wh:
        print("      none, a Work Order needs a source and a target")

    print("\n  existing operations (ERPNext):")
    for o in frappe.get_all("Operation", fields=["name"], limit=10):
        print("      %s" % o["name"])

    print("\n  existing workstations (ERPNext):")
    for w in frappe.get_all("Workstation", fields=["name"], limit=10):
        print("      %s" % w["name"])

    print("\n  for comparison, what MES holds:")
    print("      MES Process               %d" % _count("MES Process"))
    print("      MES Machine               %d" % _count("MES Machine"))
    print("      MES Item                  %d" % _count("MES Item"))
    print("      MES Item Process Route    %d" % _count("MES Item Process Route"))
    print("      MES Tool                  %d" % _count("MES Tool"))
