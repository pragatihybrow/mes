"""Import the tool master from jms_demo2.oee_tool_master.

    bench --site jms.localhost execute mes.import_tools.run
    bench --site jms.localhost execute mes.import_tools.run --kwargs "{'apply':1}"

SELECT only against the live MySQL, read with frappe_ro.

Only the master is imported. Nothing in the source links a tool to an item
or an operation, so the tool lines on a route step start empty and are
entered by a person. Physical tool UIDs are not imported either: there are
only a handful and nothing here uses them.
"""

import frappe

MT = "`tabMES Tool`"

SQL = """
select id, tool_item_code, tool_item_name, uid_prefix, is_active
  from oee_tool_master
 where trim(coalesce(tool_item_code, '')) <> ''
 order by tool_item_code
"""


def _connect():
    import pymysql

    password = frappe.conf.get("jms_mysql_password")
    if not password:
        raise RuntimeError("jms_mysql_password is not in site_config.json")
    return pymysql.connect(
        host="host.docker.internal", user="frappe_ro", password=password,
        database="jms_demo2", cursorclass=pymysql.cursors.DictCursor)


@frappe.whitelist()
def run(apply=0):
    apply = int(apply or 0)

    cn = _connect()
    try:
        cur = cn.cursor()
        cur.execute(SQL)
        rows = cur.fetchall()
        cur.close()
    finally:
        cn.close()

    print("  tools in the source master: %d" % len(rows))

    created = updated = 0
    for r in rows:
        code = (r["tool_item_code"] or "").strip()
        name = (r["tool_item_name"] or "").strip() or code
        prefix = (r["uid_prefix"] or "").strip()
        active = 1 if int(r["is_active"] or 0) else 0

        if frappe.db.exists("MES Tool", code):
            if apply:
                frappe.db.set_value("MES Tool", code, {
                    "tool_name": name, "uid_prefix": prefix,
                    "is_active": active, "legacy_id": int(r["id"] or 0),
                }, update_modified=False)
            updated += 1
            continue

        created += 1
        if not apply:
            continue
        frappe.get_doc({
            "doctype": "MES Tool",
            "tool_code": code,
            "tool_name": name,
            "uid_prefix": prefix,
            "is_active": active,
            "created_from_step": 0,
            "legacy_id": int(r["id"] or 0),
        }).insert(ignore_permissions=True)

    if apply:
        frappe.db.commit()

    print("  %s : %d" % ("created" if apply else "would create", created))
    print("  %s : %d" % ("refreshed" if apply else "would refresh", updated))

    by_prefix = frappe.db.sql(
        "select coalesce(uid_prefix, '') as p, count(*) as n from " + MT
        + " group by p order by n desc", as_dict=True)
    if by_prefix:
        print("\n  by prefix:")
        for b in by_prefix:
            print("    %-8s %d" % (b["p"] or "(none)", b["n"]))

    print("\n  MES Tool rows: %d" % frappe.db.count("MES Tool"))
    if not apply:
        print("\n  REPORT ONLY. Re-run with --kwargs \"{'apply':1}\" to write.")
    return True
