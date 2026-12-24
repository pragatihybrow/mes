"""Pre-fill the shop master times from recorded OEE runs.

    bench --site jms.localhost execute mes.import_shop_times.run
    bench --site jms.localhost execute mes.import_shop_times.run --kwargs "{'apply':1}"

Without apply it only reports. Nothing is written until you pass apply.

Source: jms_demo2.oee_entries on the live MySQL, read with the frappe_ro
account. SELECT only. The live database is never modified.

How a run becomes a master value:

  oee_entries -> job_card_items (job_card_item_id) -> job_cards.child_code
  gives the item code, because oee_entries stores only the item description.

  Runs with a zero cycle time are ignored. They are entries where the time
  was never typed in, and averaging them in would drag the number down.

  Process names are passed through incoming_process_name, so the old
  "CNC Machining" matches today's "Finish Operation".

  Only steps whose process is ticked as a CNC/VMC shop process are written.
  Everything else is counted and reported so you can see which processes
  have measured data and may be worth ticking.

  Where a route repeats the same process, every occurrence gets the same
  measured value. Correct them individually afterwards if they differ.
"""

import frappe

from mes.shop_masters import OPERATIONS

PR = OPERATIONS
ST = "`tabMES Item Process Route Step`"

SQL = """
select jc.child_code                                        as item_code,
       oe.process_name                                      as process_name,
       count(*)                                             as runs,
       round(avg(oe.cycle_minutes*60 + oe.cycle_seconds))    as cycle_sec,
       round(avg(oe.load_unload_minutes*60
                 + oe.load_unload_seconds))                  as load_sec
  from oee_entries oe
  join job_card_items ji on ji.id = oe.job_card_item_id
  join job_cards jc      on jc.job_card_no = ji.job_card_no
 where (oe.cycle_minutes*60 + oe.cycle_seconds) > 0
   and trim(coalesce(jc.child_code, '')) <> ''
 group by jc.child_code, oe.process_name
"""


def _connect():
    import pymysql

    password = frappe.conf.get("jms_mysql_password")
    if not password:
        raise RuntimeError(
            "jms_mysql_password is not in site_config.json")
    return pymysql.connect(
        host="host.docker.internal", user="frappe_ro", password=password,
        database="jms_demo2", cursorclass=pymysql.cursors.DictCursor)


@frappe.whitelist()
def run(apply=0, min_runs=1):
    from mes.route_rules import incoming_process_name

    apply = int(apply or 0)
    min_runs = int(min_runs or 1)

    shop = {r["process_name"] for r in frappe.db.sql(
        "select process_name from " + PR + " where is_shop_process = 1",
        as_dict=True)}
    print("  shop processes ticked: %d" % len(shop))

    cn = _connect()
    try:
        cur = cn.cursor()
        cur.execute(SQL)
        measured = cur.fetchall()
        cur.close()
    finally:
        cn.close()
    print("  measured item/process pairs from OEE: %d" % len(measured))

    written = 0
    locked_skipped = 0
    matched_rows = 0
    no_route = 0
    not_shop = {}
    thin = 0

    for m in measured:
        if int(m["runs"]) < min_runs:
            thin += 1
            continue

        process_name = incoming_process_name(m["process_name"])

        steps = frappe.db.sql(
            "select name, step_no,"
            " coalesce(times_set_by_user, 0) as locked from " + ST
            + " where parent = %s and mes_process = %s",
            (m["item_code"], process_name), as_dict=True)

        if not steps:
            no_route += 1
            continue

        if process_name not in shop:
            not_shop[process_name] = not_shop.get(process_name, 0) + 1
            continue

        locked_n = sum(1 for s in steps if s["locked"])
        if locked_n:
            locked_skipped += locked_n
            steps = [s for s in steps if not s["locked"]]
        if not steps:
            continue

        matched_rows += len(steps)
        if not apply:
            continue

        for s in steps:
            cycle, load = int(m["cycle_sec"] or 0), int(m["load_sec"] or 0)
            values = {"custom_cycle_seconds": cycle, "custom_load_unload_seconds": load}
            if cycle or load:
                values["time_in_mins"] = (cycle + load) / 60.0
            frappe.db.set_value("BOM Operation", s["name"], values,
                                update_modified=False)
            written += 1

    if apply and written:
        frappe.db.commit()

    print()
    print("  route steps that would be filled : %d" % matched_rows)
    print("  actually written                 : %d" % written)
    print("  no matching route step           : %d" % no_route)
    print("  left alone, set by a person      : %d" % locked_skipped)
    if thin:
        print("  below min_runs=%d                 : %d" % (min_runs, thin))

    if not_shop:
        print("\n  measured, but the process is NOT ticked as shop work.")
        print("  these are the processes worth ticking:")
        for name, count in sorted(not_shop.items(), key=lambda kv: -kv[1]):
            print("    %-36s %4d items" % (name, count))

    filled = frappe.db.sql(
        "select count(*) from " + ST
        + " where coalesce(cycle_seconds, 0) > 0")[0][0]
    total = frappe.db.count("MES Item Process Route Step")
    print("\n  route steps with a cycle time now: %d of %d" % (filled, total))

    if not apply:
        print("\n  REPORT ONLY. Nothing was written.")
        print("  Re-run with --kwargs \"{'apply':1}\" to write.")
    return True