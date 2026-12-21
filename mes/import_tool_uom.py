"""Fill tool life units from the TOOL MASTER sheet, and add missing tools.

    bench --site jms.localhost execute mes.import_tool_uom.run
    bench --site jms.localhost execute mes.import_tool_uom.run \
        --kwargs "{'apply':1}"
    bench --site jms.localhost execute mes.import_tool_uom.run \
        --kwargs "{'apply':1,'create_missing':0}"

Source: an .xlsx on this machine, sheet TOOL MASTER. Nothing is read
from MySQL and nothing on the live system is touched.

  column A   Tool Item Code       matches MES Tool
  column B   Standard Item Name   used when creating a tool
  column L   Tracking Type        METER or MINUTE, stored as uom
  column M   Life Unit            the label, may say "Minute / Corner"

A tool whose life is tracked per corner is an indexable insert. The
arithmetic still counts in minutes, which is why the unit and the label
are stored separately rather than collapsing four values into two.
"""

import frappe

DEFAULT_PATH = "/home/nmtg/Downloads/NMTG Tool Management & OEE.xlsx"
SHEET = "TOOL MASTER"
FIRST_DATA_ROW = 3
VALID_UOM = ("METER", "MINUTE")


def _rows(path):
    import openpyxl

    ws = openpyxl.load_workbook(path, read_only=True, data_only=True)[SHEET]
    out = []
    for row in ws.iter_rows(min_row=FIRST_DATA_ROW, max_col=13,
                            values_only=True):
        code = str(row[0]).strip() if row[0] else ""
        if not code:
            continue
        out.append({
            "code": code,
            "name": str(row[1]).strip() if row[1] else "",
            "uom": str(row[11] or "").strip().upper(),
            "life_unit": str(row[12] or "").strip(),
        })
    return out


def run(apply=0, create_missing=1, path=None):
    apply = int(apply)
    create_missing = int(create_missing)
    path = path or DEFAULT_PATH

    for field in ("uom", "life_unit"):
        if not frappe.db.has_column("MES Tool", field):
            print("  MES Tool has no %s column." % field)
            print("  Run mes.setup_tool_uom_fields.run first.")
            return

    try:
        rows = _rows(path)
    except FileNotFoundError:
        print("  file not found: %s" % path)
        print("  pass another with --kwargs \"{'path':'/some/file.xlsx'}\"")
        return
    print("  rows read from the sheet: %d" % len(rows))

    have = {r[0] for r in frappe.db.sql("select name from `tabMES Tool`")}
    print("  tools already in Frappe : %d" % len(have))

    filled = 0
    unchanged = 0
    created = 0
    bad_uom = []
    no_name = []
    seen = set()

    for r in rows:
        code = r["code"]
        if code in seen:
            continue
        seen.add(code)

        if r["uom"] and r["uom"] not in VALID_UOM:
            bad_uom.append((code, r["uom"]))
            continue

        if code in have:
            before = frappe.db.get_value(
                "MES Tool", code, ["uom", "life_unit"], as_dict=True) or {}
            if ((before.get("uom") or "") == r["uom"]
                    and (before.get("life_unit") or "") == r["life_unit"]):
                unchanged += 1
                continue
            filled += 1
            if apply:
                frappe.db.set_value("MES Tool", code, {
                    "uom": r["uom"], "life_unit": r["life_unit"],
                }, update_modified=False)
            continue

        if not create_missing:
            continue
        if not r["name"]:
            no_name.append(code)
            continue
        created += 1
        if apply:
            frappe.get_doc({
                "doctype": "MES Tool",
                "tool_code": code,
                "tool_name": r["name"],
                "uid_prefix": code.split("-")[0] if "-" in code else "",
                "is_active": 1,
                "created_from_step": 0,
                "legacy_id": 0,
                "uom": r["uom"],
                "life_unit": r["life_unit"],
            }).insert(ignore_permissions=True)

    if apply:
        frappe.db.commit()

    print("")
    print("  units %s          : %d"
          % ("filled" if apply else "to fill ", filled))
    print("  already correct            : %d" % unchanged)
    print("  tools %s        : %d"
          % ("created" if apply else "to create", created))

    if bad_uom:
        print("\n  unexpected tracking type, skipped:")
        for code, value in bad_uom[:15]:
            print("      %-12s %r" % (code, value))
    if no_name:
        print("\n  no name in the sheet, not created: %s" % no_name[:15])

    if apply:
        print("\n  MES Tool rows now: %d" % frappe.db.count("MES Tool"))
        for row in frappe.db.sql(
                "select coalesce(uom, '') as uom, count(*) as n"
                " from `tabMES Tool` group by uom order by n desc",
                as_dict=True):
            print("      uom=%-10r %4d" % (row["uom"], row["n"]))
    else:
        print("\n  DRY RUN. Nothing was written. Add apply=1 to write.")


def report(limit=15):
    """A look at what is stored, to check a run by eye."""
    rows = frappe.db.sql(
        "select name, tool_name, coalesce(uom, '') as uom,"
        " coalesce(life_unit, '') as life_unit from `tabMES Tool`"
        " order by name limit %s", (int(limit),), as_dict=True)
    for r in rows:
        print("  %-12s %-34s %-8s %s"
              % (r["name"], (r["tool_name"] or "")[:34], r["uom"],
                 r["life_unit"]))
