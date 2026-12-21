"""Seed the machine master and the allowed machines per route step.

    bench --site jms.localhost execute mes.import_machines.run
    bench --site jms.localhost execute mes.import_machines.run --kwargs "{'apply':1}"

Without apply it only reports. Source is jms_demo2.oee_entries on the live
MySQL, read with frappe_ro. SELECT only, the live database is untouched.

Rules applied:

  Main machine. For an item's step, the machine with the EARLIEST recorded
  run is the main one. Every other machine on that step is an alternate.
  This uses EVERY recorded run. min_runs never removes a machine from the
  list and never changes which one is main: a machine that ran the step
  belongs on the step. An earlier cut filtered the list first, which let
  min_runs silently promote the wrong machine to main.

  Cycle override. A machine gets its own cycle time only where the measured
  average differs from the step's standard by more than 5 percent. Otherwise
  the override stays 0, meaning "use the step standard". The measured values
  are kept separately as read-only reference whatever happens.

  min_runs governs one thing only: whether a measured time is trusted
  enough to become a cycle override. A machine below it is still listed and
  still keeps its measured value as read-only reference.

  Zero-time runs are ignored, as in the times import.

  Process names pass through incoming_process_name, so the historic
  "CNC Machining" matches today's "Finish Operation".

  Only steps whose process is ticked as a CNC/VMC shop process are seeded.
"""

import frappe

PR = "`tabMES Process`"
ST = "`tabMES Item Process Route Step`"

MACHINES_SQL = """
select machine_no, machine_id,
       max(machine_name)     as machine_name,
       max(machine_category) as machine_category,
       max(zone)             as zone,
       count(*)              as runs
  from oee_entries
 where trim(coalesce(machine_no, '')) <> ''
 group by machine_no, machine_id
"""

USAGE_SQL = """
select jc.child_code          as item_code,
       oe.process_name        as process_name,
       oe.machine_no          as machine_no,
       count(*)               as runs,
       min(oe.entry_date)     as first_run,
       max(oe.entry_date)     as last_run,
       round(avg(oe.cycle_minutes*60 + oe.cycle_seconds))  as cycle_sec,
       round(avg(oe.load_unload_minutes*60
                 + oe.load_unload_seconds))                as load_sec
  from oee_entries oe
  join job_card_items ji on ji.id = oe.job_card_item_id
  join job_cards jc      on jc.job_card_no = ji.job_card_no
 where (oe.cycle_minutes*60 + oe.cycle_seconds) > 0
   and trim(coalesce(jc.child_code, '')) <> ''
   and trim(coalesce(oe.machine_no, '')) <> ''
 group by jc.child_code, oe.process_name, oe.machine_no
 order by jc.child_code, oe.process_name, min(oe.entry_date)
"""

OVERRIDE_TOLERANCE = 0.05   # 5 percent


def _connect():
    import pymysql

    password = frappe.conf.get("jms_mysql_password")
    if not password:
        raise RuntimeError("jms_mysql_password is not in site_config.json")
    return pymysql.connect(
        host="host.docker.internal", user="frappe_ro", password=password,
        database="jms_demo2", cursorclass=pymysql.cursors.DictCursor)


def _fetch(sql):
    cn = _connect()
    try:
        cur = cn.cursor()
        cur.execute(sql)
        rows = cur.fetchall()
        cur.close()
        return rows
    finally:
        cn.close()


@frappe.whitelist()
def run(apply=0, min_runs=1, reset=0):
    from mes.route_rules import incoming_process_name

    apply = int(apply or 0)
    min_runs = int(min_runs or 1)
    reset = int(reset or 0)

    if reset and apply:
        removed = frappe.db.count("MES Item Process Machine")
        frappe.db.sql("delete from `tabMES Item Process Machine`")
        print("  cleared %d existing step/machine rows" % removed)

    # ---- 1. the machine master -----------------------------------------
    machines = _fetch(MACHINES_SQL)
    print("  machines seen in OEE history: %d" % len(machines))

    created = 0
    for m in machines:
        code = (m["machine_no"] or "").strip()
        if not code or frappe.db.exists("MES Machine", code):
            continue
        if not apply:
            created += 1
            continue
        frappe.get_doc({
            "doctype": "MES Machine",
            "machine_no": code,
            "machine_name": (m["machine_name"] or "").strip() or code,
            "machine_category": (m["machine_category"] or "").strip(),
            "zone": (m["zone"] or "").strip(),
            "is_active": 1,
            "legacy_id": int(m["machine_id"] or 0),
        }).insert(ignore_permissions=True)
        created += 1
    print("  machines %s: %d" % ("created" if apply else "would create", created))

    # ---- 2. allowed machines per step -----------------------------------
    shop = {r["process_name"] for r in frappe.db.sql(
        "select process_name from " + PR + " where is_shop_process = 1",
        as_dict=True)}

    usage = _fetch(USAGE_SQL)
    print("  measured item/process/machine rows: %d" % len(usage))

    # group by (item, process) so the earliest machine can be found
    grouped = {}
    for u in usage:
        # No min_runs here. Every machine that ran the step is listed, so
        # the earliest-run rule sees the true first machine.
        process_name = incoming_process_name(u["process_name"])
        if process_name not in shop:
            continue
        grouped.setdefault((u["item_code"], process_name), []).append(u)

    locked = {(r["item_code"], int(r["step_no"])) for r in frappe.db.sql(
        "select distinct item_code, step_no"
        " from `tabMES Item Process Machine`"
        " where coalesce(set_by_user, 0) = 1", as_dict=True)}
    if locked:
        print("  steps curated by a person         : %d" % len(locked))

    locked_skipped = 0
    rows_planned = 0
    rows_written = 0
    overrides = 0
    multi = 0
    no_step = 0
    thin_main = []
    outliers = []

    for (item_code, process_name), uses in grouped.items():
        steps = frappe.db.sql(
            "select step_no, coalesce(cycle_seconds, 0) as cycle_seconds"
            " from " + ST + " where parent = %s and mes_process = %s",
            (item_code, process_name), as_dict=True)

        if not steps:
            no_step += 1
            continue

        uses.sort(key=lambda u: (u["first_run"] or "9999-12-31",
                                 u["machine_no"]))
        if len(uses) > 1:
            multi += 1
            if int(uses[0]["runs"] or 0) < min_runs:
                thin_main.append((item_code, process_name,
                                  uses[0]["machine_no"],
                                  int(uses[0]["runs"] or 0),
                                  int(uses[0]["cycle_sec"] or 0),
                                  uses[1]["machine_no"],
                                  int(uses[1]["cycle_sec"] or 0)))

        for step in steps:
            if (item_code, int(step["step_no"])) in locked:
                locked_skipped += 1
                continue
            standard = int(step["cycle_seconds"] or 0)

            for index, u in enumerate(uses):
                measured = int(u["cycle_sec"] or 0)
                trusted = int(u["runs"] or 0) >= min_runs

                override = 0
                if trusted and standard and measured:
                    if abs(measured - standard) > standard * OVERRIDE_TOLERANCE:
                        override = measured

                if (standard and measured
                        and (measured > standard * 3 or measured * 3 < standard)):
                    outliers.append((item_code, step["step_no"],
                                     u["machine_no"], measured, standard,
                                     int(u["runs"] or 0)))

                if override:
                    overrides += 1
                rows_planned += 1

                if not apply:
                    continue

                name = "%s::%s::%s" % (item_code, step["step_no"],
                                       u["machine_no"])
                if frappe.db.exists("MES Item Process Machine", name):
                    continue

                if not frappe.db.exists("MES Machine", u["machine_no"]):
                    continue

                frappe.get_doc({
                    "doctype": "MES Item Process Machine",
                    "item_code": item_code,
                    "step_no": step["step_no"],
                    "process_name": process_name,
                    "machine": u["machine_no"],
                    "is_main": 1 if index == 0 else 0,
                    "cycle_seconds": override,
                    "observed_cycle_seconds": measured,
                    "observed_load_seconds": int(u["load_sec"] or 0),
                    "observed_runs": int(u["runs"] or 0),
                    "first_run": u["first_run"],
                    "last_run": u["last_run"],
                }).insert(ignore_permissions=True)
                rows_written += 1

    if apply and (created or rows_written):
        frappe.db.commit()

    if apply:
        # The flag is authoritative only after every row exists, so it is
        # recomputed here rather than trusted from the insert order.
        print()
        fix_mains()

    print()
    print("  step/machine rows %s : %d" % (
        "written" if apply else "would write", rows_written if apply else rows_planned))
    print("  steps with more than one machine  : %d" % multi)
    print("  machine-specific cycle overrides  : %d" % overrides)
    print("  no matching route step            : %d" % no_step)
    print("  left alone, curated by a person   : %d" % locked_skipped)
    print()
    print("  MES Machine rows              : %d" % frappe.db.count("MES Machine"))
    print("  MES Item Process Machine rows : %d"
          % frappe.db.count("MES Item Process Machine"))

    if thin_main:
        print("\n  MAIN machine decided by fewer than %d runs (%d steps)."
              % (min_runs, len(thin_main)))
        print("  Listed because it ran first, which is the rule, but the")
        print("  measured time rests on very little:")
        for item, proc, mach, runs, cyc, alt, altcyc in thin_main[:12]:
            print("    %-14s %-24s %-9s %d run @ %ss  vs  %-9s @ %ss"
                  % (item, proc, mach, runs, cyc, alt, altcyc))
        if len(thin_main) > 12:
            print("    ... %d more" % (len(thin_main) - 12))

    if outliers:
        print("\n  measured time more than 3x away from the step standard"
              " (%d rows):" % len(outliers))
        for item, step_no, mach, measured, standard, runs in outliers[:12]:
            print("    %-14s step %-3s %-9s measured=%ss standard=%ss (%d runs)"
                  % (item, step_no, mach, measured, standard, runs))
        if len(outliers) > 12:
            print("    ... %d more" % (len(outliers) - 12))

    if not apply:
        print("\n  REPORT ONLY. Nothing was written.")
        print("  Re-run with --kwargs \"{'apply':1,'reset':1}\" to write.")
    return True


@frappe.whitelist()
def fix_mains():
    """Recompute is_main for every item+step, from first_run.

    The seeding loop set the flag as it inserted, which depended on the
    order rows arrived in. That produced a step with two mains. This pass
    does not care how the rows got there: for each item and step it clears
    every flag and sets exactly one, on the machine with the earliest
    first_run, breaking ties by machine name so it is repeatable.

    Safe to run at any time. It is also run automatically at the end of
    an apply.
    """
    groups = frappe.db.sql(
        "select item_code, step_no from `tabMES Item Process Machine`"
        " group by item_code, step_no"
        " having max(coalesce(set_by_user, 0)) = 0", as_dict=True)

    changed = 0
    for g in groups:
        rows = frappe.db.sql(
            "select name, machine, is_main, first_run"
            " from `tabMES Item Process Machine`"
            " where item_code = %s and step_no = %s",
            (g["item_code"], g["step_no"]), as_dict=True)

        winner = sorted(
            rows,
            key=lambda r: (r["first_run"] or frappe.utils.getdate("2999-12-31"),
                           r["machine"] or ""))[0]["name"]

        for r in rows:
            want = 1 if r["name"] == winner else 0
            if int(r["is_main"] or 0) != want:
                frappe.db.set_value("MES Item Process Machine", r["name"],
                                    "is_main", want, update_modified=False)
                changed += 1

    frappe.db.commit()

    bad = frappe.db.sql(
        "select count(*) from (select item_code, step_no"
        " from `tabMES Item Process Machine` group by item_code, step_no"
        " having sum(is_main) <> 1) t")[0][0]

    print("  groups checked : %d" % len(groups))
    print("  flags changed  : %d" % changed)
    print("  groups still wrong: %d  %s" % (bad, "OK" if not bad else "STILL BAD"))
    return not bad


@frappe.whitelist()
def show(item_code):
    """bench --site <site> execute mes.import_machines.show --kwargs "{'item_code':'NAOTR0000465'}" """
    rows = frappe.db.sql(
        "select step_no, process_name, machine, is_main, cycle_seconds,"
        " observed_cycle_seconds, observed_runs, first_run"
        " from `tabMES Item Process Machine` where item_code = %s"
        " order by step_no, is_main desc, first_run", (item_code,), as_dict=True)
    if not rows:
        print("  no machines recorded for " + item_code)
        return
    current = None
    for r in rows:
        if r["step_no"] != current:
            current = r["step_no"]
            print("\n  step %02d  %s" % (r["step_no"], r["process_name"]))
        print("    %-10s %-10s override=%-5s measured=%-5s runs=%-4s since %s"
              % (r["machine"], "MAIN" if r["is_main"] else "alternate",
                 r["cycle_seconds"] or "-", r["observed_cycle_seconds"],
                 r["observed_runs"], r["first_run"]))
