"""Demo: a Work Order in ERPNext, its Job Cards read back by MES.

    bench --site jms.localhost execute mes.erp_demo.seed
    bench --site jms.localhost execute mes.erp_demo.seed \
        --kwargs "{'apply':1}"
    bench --site jms.localhost execute mes.erp_demo.read
    bench --site jms.localhost execute mes.erp_demo.clean \
        --kwargs "{'apply':1}"

Everything is created inside Frappe on this machine. The live MySQL is
never touched.

What it shows. ERPNext owns the Work Order and raises one Job Card per
operation. MES owns what ERPNext has no place for: setup minutes, the
main and alternate machines, measured cycles, and tool lines. The read
puts the two side by side against the same operation.
"""

import frappe

from mes.bom_master import ROUTE_STEPS
from mes.shop_masters import WORKSTATIONS

ITEM = "NAOTR0000465"
RM = ITEM + "-RM"
QTY = 5
ST = ROUTE_STEPS
IPM = "`tabMES Item Process Machine`"
IPT = "`tabMES Item Process Tool`"
GENERAL_WS = "General Shop"


def _company():
    rows = frappe.get_all("Company", fields=["name", "abbr"], limit=1)
    assert rows, "no Company on this site"
    return rows[0]


def _warehouse(keyword, abbr):
    name = "%s - %s" % (keyword, abbr)
    if frappe.db.exists("Warehouse", name):
        return name
    rows = frappe.get_all("Warehouse", filters={"is_group": 0},
                          fields=["name"], limit=1)
    assert rows, "no usable Warehouse"
    return rows[0]["name"]


def _item_group():
    rows = frappe.get_all("Item Group", filters={"is_group": 0},
                          fields=["name"], limit=1)
    if rows:
        return rows[0]["name"]
    return "All Item Groups"


def _uom():
    for candidate in ("Nos", "Unit", "Each"):
        if frappe.db.exists("UOM", candidate):
            return candidate
    return frappe.get_all("UOM", fields=["name"], limit=1)[0]["name"]


def _hsn():
    """india_compliance makes this mandatory on Item. Use a real one."""
    if not frappe.db.table_exists("GST HSN Code"):
        return None
    rows = frappe.db.sql(
        "select name from `tabGST HSN Code`"
        " where char_length(name) in (6, 8)"
        " order by char_length(name), name limit 1")
    return rows[0][0] if rows else None


def _route_steps(item_code):
    return frappe.db.sql(
        "select step_no, mes_process,"
        " coalesce(cycle_seconds, 0) as cycle_seconds,"
        " coalesce(load_unload_seconds, 0) as load_unload_seconds,"
        " coalesce(setup_minutes, 0) as setup_minutes"
        " from " + ST + " where parent = %s order by step_no",
        (item_code,), as_dict=True)


def _main_machine(item_code, step_no):
    rows = frappe.db.sql(
        "select p.machine, coalesce(mc.machine_name, '') as machine_name"
        " from " + IPM + " p"
        " left join " + WORKSTATIONS + " mc on mc.name = p.machine"
        " where p.item_code = %s and p.step_no = %s and p.is_main = 1"
        " limit 1", (item_code, step_no), as_dict=True)
    return rows[0] if rows else None


def seed(apply=0, item_code=None, qty=None):
    apply = int(apply)
    item_code = item_code or ITEM
    qty = int(qty or QTY)

    steps = _route_steps(item_code)
    if not steps:
        print("  no MES route for %s" % item_code)
        return
    print("  MES route steps: %d" % len(steps))

    company = _company()
    abbr = company["abbr"]
    wip = _warehouse("Work In Progress", abbr)
    fg = _warehouse("Finished Goods", abbr)
    group = _item_group()
    uom = _uom()
    print("  company   : %s" % company["name"])
    print("  wip / fg  : %s  |  %s" % (wip, fg))
    print("  item group: %s     uom: %s" % (group, uom))

    # Which workstation each step runs on.
    plan = []
    workstations = {}
    for s in steps:
        main = _main_machine(item_code, s["step_no"])
        if main:
            ws = "%s %s" % (main["machine"], main["machine_name"])
            ws = ws.strip()
        else:
            ws = GENERAL_WS
        workstations[ws] = True
        minutes = max(1, int(round(
            (s["cycle_seconds"] + s["load_unload_seconds"]) / 60.0)))
        plan.append({"step_no": s["step_no"], "operation": s["mes_process"],
                     "workstation": ws, "minutes": minutes,
                     "setup": s["setup_minutes"]})

    print("\n  operations to create: %d"
          % len({p["operation"] for p in plan}))
    print("  workstations to create: %d" % len(workstations))
    for p in plan:
        print("      step %-3s %-26s %-22s %3d min/pc  setup %s"
              % (p["step_no"], p["operation"], p["workstation"],
                 p["minutes"], p["setup"] or "-"))

    if not apply:
        print("\n  DRY RUN. Nothing created. Add apply=1 to build it.")
        return

    # Manufacturing Settings: capacity planning needs workstation hours,
    # which a demo has no reason to set up.
    if frappe.db.exists("DocType", "Manufacturing Settings"):
        meta = frappe.get_meta("Manufacturing Settings")
        names = {df.fieldname for df in meta.fields}
        if "disable_capacity_planning" in names:
            frappe.db.set_single_value(
                "Manufacturing Settings", "disable_capacity_planning", 1)
            print("\n  capacity planning disabled for the demo")

        # A BOM may not carry operations unless this is on, and without
        # operations ERPNext never raises Job Cards. The fieldname moves
        # between versions, so find it by its label.
        turned_on = []
        for df in meta.fields:
            if df.fieldtype != "Check":
                continue
            label = (df.label or "").lower()
            if "operation" in label and "job card" in label:
                frappe.db.set_single_value(
                    "Manufacturing Settings", df.fieldname, 1)
                turned_on.append(df.fieldname)
        frappe.db.commit()
        frappe.clear_cache()
        if turned_on:
            print("  operations and job cards enabled: %s"
                  % ", ".join(turned_on))
        else:
            print("  WARNING: could not find the Enable Operations and")
            print("  Job Cards setting. Turn it on by hand in")
            print("  Manufacturing Settings, then run this again.")

    for ws in workstations:
        if not frappe.db.exists("Workstation", ws):
            frappe.get_doc({"doctype": "Workstation",
                            "workstation_name": ws}).insert(
                                ignore_permissions=True)
    print("  workstations ready: %d" % len(workstations))

    for name in {p["operation"] for p in plan}:
        if not frappe.db.exists("Operation", name):
            frappe.get_doc({"doctype": "Operation",
                            "name": name,
                            "__newname": name}).insert(
                                ignore_permissions=True)
    print("  operations ready")

    hsn = _hsn()
    if hsn:
        print("  hsn code for the demo items: %s" % hsn)
    for code, is_fg in ((RM, 0), (item_code, 1)):
        if frappe.db.exists("Item", code):
            continue
        payload = {
            "doctype": "Item", "item_code": code, "item_name": code,
            "item_group": group, "stock_uom": uom,
            "is_stock_item": 1,
            "default_material_request_type": "Manufacture" if is_fg
            else "Purchase",
        }
        if hsn and frappe.db.has_column("Item", "gst_hsn_code"):
            payload["gst_hsn_code"] = hsn
        frappe.get_doc(payload).insert(ignore_permissions=True)
    print("  items ready: %s and %s" % (item_code, RM))

    bom_name = frappe.db.get_value(
        "BOM", {"item": item_code, "docstatus": 1}, "name")
    if not bom_name:
        bom = frappe.get_doc({
            "doctype": "BOM", "item": item_code, "quantity": 1,
            "company": company["name"], "uom": uom,
            "with_operations": 1, "currency": "INR",
            "operations": [{
                "operation": p["operation"],
                "workstation": p["workstation"],
                "time_in_mins": p["minutes"],
                "description": "step %s" % p["step_no"],
            } for p in plan],
            "items": [{
                "item_code": RM, "qty": 1, "uom": uom, "rate": 1,
            }],
        })
        bom.insert(ignore_permissions=True)
        bom.submit()
        bom_name = bom.name
    print("  BOM: %s" % bom_name)

    stores = _warehouse("Stores", abbr)
    print("  source warehouse: %s" % stores)
    wo = frappe.get_doc({
        "doctype": "Work Order", "production_item": item_code,
        "bom_no": bom_name, "qty": qty, "company": company["name"],
        "wip_warehouse": wip, "fg_warehouse": fg,
        "source_warehouse": stores,
        "use_multi_level_bom": 0,
    })
    wo.insert(ignore_permissions=True)

    # Each required item needs its own source warehouse before submit.
    missing = [r for r in (wo.required_items or [])
               if not r.get("source_warehouse")]
    if missing:
        for row in missing:
            row.source_warehouse = stores
        wo.save(ignore_permissions=True)
        print("  source warehouse set on %d material row(s)" % len(missing))

    wo.submit()
    frappe.db.commit()
    print("  Work Order: %s  for %d pcs" % (wo.name, qty))

    cards = frappe.get_all("Job Card", filters={"work_order": wo.name},
                           fields=["name"])
    print("  ERPNext raised %d Job Cards" % len(cards))
    print("\n  now read them:")
    print("    bench --site jms.localhost execute mes.erp_demo.read")


def read(work_order=None):
    """Job Cards from ERPNext, with the MES data for the same operation."""
    if not work_order:
        rows = frappe.get_all("Work Order", filters={"production_item": ITEM},
                              fields=["name"], order_by="creation desc",
                              limit=1)
        if not rows:
            print("  no Work Order for %s. Run seed with apply=1 first."
                  % ITEM)
            return
        work_order = rows[0]["name"]

    wo = frappe.db.get_value(
        "Work Order", work_order,
        ["production_item", "qty", "status"], as_dict=True)
    print("  Work Order %s   item %s   qty %s   %s"
          % (work_order, wo["production_item"], wo["qty"], wo["status"]))
    print("  (this is what your old system called one job card)")
    print("")

    cards = frappe.get_all(
        "Job Card", filters={"work_order": work_order},
        fields=["name", "operation", "workstation", "for_quantity",
                "status", "sequence_id"],
        order_by="sequence_id, creation")
    print("  ERPNext Job Cards: %d  (one per operation)\n" % len(cards))

    item_code = wo["production_item"]
    for c in cards:
        step = frappe.db.sql(
            "select step_no, coalesce(cycle_seconds,0) as cycle_seconds,"
            " coalesce(load_unload_seconds,0) as load_unload_seconds,"
            " coalesce(setup_minutes,0) as setup_minutes"
            " from " + ST + " where parent = %s and mes_process = %s"
            " limit 1", (item_code, c["operation"]), as_dict=True)
        step = step[0] if step else None

        print("  %s" % c["name"])
        print("      ERPNext : %-26s %-20s qty %s  %s"
              % (c["operation"], c["workstation"] or "-",
                 c["for_quantity"], c["status"]))

        if not step:
            print("      MES     : no route step for this operation")
            print("")
            continue

        machines = frappe.db.sql(
            "select p.machine, p.is_main,"
            " coalesce(mc.machine_name, '') as machine_name,"
            " coalesce(p.observed_runs, 0) as runs"
            " from " + IPM + " p"
            " left join " + WORKSTATIONS + " mc on mc.name = p.machine"
            " where p.item_code = %s and p.step_no = %s"
            " order by p.is_main desc, p.machine",
            (item_code, step["step_no"]), as_dict=True)
        tools = frappe.db.sql(
            "select p.line_no, p.tool, coalesce(p.qty_per_piece,0) as qty,"
            " coalesce(p.uom,'') as uom"
            " from " + IPT + " p where p.item_code = %s and p.step_no = %s"
            " order by p.line_no", (item_code, step["step_no"]), as_dict=True)

        print("      MES     : setup %s min, cycle %ss, load %ss"
              % (step["setup_minutes"] or "-", step["cycle_seconds"],
                 step["load_unload_seconds"]))
        if machines:
            print("      machines: %s" % ", ".join(
                "%s %s%s" % (m["machine"], m["machine_name"],
                             " (main)" if m["is_main"] else "")
                for m in machines))
        if tools:
            print("      tools   : %s" % ", ".join(
                "%s x %s %s" % (t["qty"], t["tool"], t["uom"])
                for t in tools))
        print("")

    print("  ERPNext holds the order, the operation and the quantity.")
    print("  MES holds the setup, the machines and the tools.")
    print("  They meet on the operation name.")


def clean(apply=0):
    """Remove everything the demo created."""
    apply = int(apply)
    wos = frappe.get_all("Work Order", filters={"production_item": ITEM},
                         fields=["name", "docstatus"])
    boms = frappe.get_all("BOM", filters={"item": ITEM},
                          fields=["name", "docstatus"])
    print("  work orders: %d   boms: %d   items: %s"
          % (len(wos), len(boms),
             [c for c in (ITEM, RM) if frappe.db.exists("Item", c)]))
    if not apply:
        print("\n  DRY RUN. Add apply=1 to delete.")
        return

    for wo in wos:
        for jc in frappe.get_all("Job Card",
                                 filters={"work_order": wo["name"]},
                                 fields=["name", "docstatus"]):
            if jc["docstatus"] == 1:
                frappe.get_doc("Job Card", jc["name"]).cancel()
            frappe.delete_doc("Job Card", jc["name"], force=1,
                              ignore_permissions=True)
        if wo["docstatus"] == 1:
            frappe.get_doc("Work Order", wo["name"]).cancel()
        frappe.delete_doc("Work Order", wo["name"], force=1,
                          ignore_permissions=True)
    for b in boms:
        if b["docstatus"] == 1:
            frappe.get_doc("BOM", b["name"]).cancel()
        frappe.delete_doc("BOM", b["name"], force=1, ignore_permissions=True)
    for code in (ITEM, RM):
        if frappe.db.exists("Item", code):
            frappe.delete_doc("Item", code, force=1, ignore_permissions=True)
    frappe.db.commit()
    print("  removed. Operations and Workstations were left in place.")
