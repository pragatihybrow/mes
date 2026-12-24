"""Fill setup_minutes on route steps from OEE loss code A7.

    bench --site jms.localhost execute mes.import_setup_minutes.run
    bench --site jms.localhost execute mes.import_setup_minutes.run \
        --kwargs "{'apply':1,'min_runs':2}"

Source: jms_demo2.oee_entry_losses + oee_entries on the live MySQL, read
with the frappe_ro account. SELECT only. The live database is never
modified.

What A7 is. Loss code A7 is the setup time an operator records against a
run. The data proves it is a flat per-setup figure, not a per-piece one:
the same machine and operation records 10 minutes for 30 pieces and 10
minutes for 120 pieces. So the minutes are stored exactly as recorded and
are NEVER divided by quantity. Total setup for a job card is this figure
once, not this figure times the quantity. That is the opposite of how
cycle_seconds and the tool quantities work, and it is deliberate.

How a run becomes a master value:

  oee_entry_losses -> oee_entries (oee_entry_id)
  oee_entries -> job_card_items (job_card_item_id) -> job_cards.child_code
  gives the item code, because oee_entries stores only the description.

  The master value is the MEDIAN of the recorded setups for that item and
  operation, not the average. One operation averages 52 minutes across 788
  entries but ranges from 2 to 250. A median ignores both tails; an average
  does not.

  Process names are passed through incoming_process_name, so the old
  "CNC Machining" matches today's "Finish Operation".

  Only steps whose process is ticked as a CNC/VMC shop process are written.
  Everything else is counted and reported, so you can see which operations
  have setup data and may be worth ticking. Milling and Collar Cutting are
  the two to look at.

  Where a route repeats the same process, every occurrence gets the same
  value. Correct them individually afterwards if they differ.
"""

import frappe

from mes.bom_master import ROUTE_STEPS
from mes.shop_masters import OPERATIONS

PR = OPERATIONS
ST = ROUTE_STEPS

# A median setup beyond this many minutes is reported rather than trusted.
# Eight hours of setup is possible on a large job but is worth a look.
REVIEW_MINUTES = 480

SQL = """
select jc.child_code      as item_code,
       oe.process_name    as process_name,
       el.loss_minutes    as setup_min
  from oee_entry_losses el
  join oee_entries oe     on oe.id = el.oee_entry_id
  join job_card_items ji  on ji.id = oe.job_card_item_id
  join job_cards jc       on jc.job_card_no = ji.job_card_no
 where el.loss_code_snapshot = 'A7'
   and el.loss_minutes > 0
   and trim(coalesce(jc.child_code, '')) <> ''
"""


def _connect():
    import pymysql

    password = frappe.conf.get("jms_mysql_password")
    if not password:
        raise RuntimeError("jms_mysql_password is not in site_config.json")
    return pymysql.connect(
        host="host.docker.internal", user="frappe_ro", password=password,
        database="jms_demo2", cursorclass=pymysql.cursors.DictCursor)


def _median(values):
    """Middle value. Even count takes the mean of the middle two."""
    vals = sorted(values)
    n = len(vals)
    mid = n // 2
    if n % 2:
        return vals[mid]
    return (vals[mid - 1] + vals[mid]) / 2.0


def run(apply=0, min_runs=1, limit_items=0):
    from mes.route_rules import incoming_process_name

    apply = int(apply)
    min_runs = int(min_runs)
    limit_items = int(limit_items)

    if not frappe.db.has_column("BOM Operation", "custom_setup_minutes"):
        print("  custom_setup_minutes is not on BOM Operation.")
        print("  Run bench migrate first.")
        return

    shop = {r.process_name for r in frappe.db.sql(
        "select process_name from " + PR + " where is_shop_process = 1",
        as_dict=True)}
    print("  shop processes ticked: %d" % len(shop))

    cn = _connect()
    try:
        cur = cn.cursor()
        cur.execute(SQL)
        rows = cur.fetchall()
        cur.close()
    finally:
        cn.close()
    print("  A7 rows read from OEE: %d" % len(rows))

    # Group the raw minutes by item and the process name as it maps today.
    groups = {}
    for r in rows:
        name = incoming_process_name(r["process_name"]) or r["process_name"]
        key = (r["item_code"], name)
        groups.setdefault(key, []).append(float(r["setup_min"]))
    print("  item/operation pairs: %d" % len(groups))

    not_shop = {}
    thin = 0
    no_step = 0
    written = 0
    locked_skipped = 0
    review = []
    seen_items = set()

    for (item_code, name), mins in sorted(groups.items()):
        if name not in shop:
            not_shop[name] = not_shop.get(name, 0) + len(mins)
            continue
        if len(mins) < min_runs:
            thin += 1
            continue

        value = int(round(_median(mins)))
        if value <= 0:
            continue
        if value > REVIEW_MINUTES:
            review.append((item_code, name, value, len(mins)))

        steps = frappe.db.sql(
            "select name, step_no,"
            " coalesce(setup_set_by_user, 0) as locked from " + ST
            + " where parent = %s and mes_process = %s",
            (item_code, name), as_dict=True)
        if not steps:
            no_step += 1
            continue

        if limit_items and item_code not in seen_items \
                and len(seen_items) >= limit_items:
            continue
        seen_items.add(item_code)

        for s in steps:
            if s.locked:
                locked_skipped += 1
                continue
            if apply:
                frappe.db.set_value(
                    "BOM Operation", s.name,
                    "custom_setup_minutes", value, update_modified=False)
            written += 1

    if apply:
        frappe.db.commit()

    print("")
    print("  route steps %s: %d"
          % ("written" if apply else "that WOULD be written", written))
    print("  pairs skipped, fewer than %d recorded setups: %d"
          % (min_runs, thin))
    print("  pairs with no matching route step: %d" % no_step)
    print("  steps left alone, set by a person: %d" % locked_skipped)

    if not_shop:
        print("")
        print("  operations with setup data that are NOT ticked as shop")
        print("  processes, so nothing was written against them:")
        for name, n in sorted(not_shop.items(), key=lambda kv: -kv[1])[:15]:
            print("      %-28s %5d entries" % (name, n))

    if review:
        print("")
        print("  medians above %d minutes, worth a look:" % REVIEW_MINUTES)
        for item_code, name, value, n in sorted(
                review, key=lambda t: -t[2])[:15]:
            print("      %-16s %-24s %5d min  (%d entries)"
                  % (item_code, name, value, n))

    if not apply:
        print("")
        print("  DRY RUN. Nothing was written. Add apply=1 to write.")


def report(item_code):
    """Show what is stored for one item, to check a run by eye."""
    rows = frappe.db.sql(
        "select step_no, mes_process, setup_minutes, cycle_seconds"
        " from " + ST + " where parent = %s order by step_no",
        item_code, as_dict=True)
    if not rows:
        print("  no route steps for %s" % item_code)
        return
    for r in rows:
        print("  step %-3s %-26s setup %-6s cycle %s"
              % (r.step_no, r.mes_process,
                 r.setup_minutes if r.setup_minutes else "-",
                 r.cycle_seconds if r.cycle_seconds else "-"))
