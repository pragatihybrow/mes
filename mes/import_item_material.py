"""Seed material and cut size onto the process master from job card history.

    bench --site jms.localhost execute mes.import_item_material.run
    bench --site jms.localhost execute mes.import_item_material.run \
        --kwargs "{'apply':1}"

Source: jms_demo2.job_card_items joined to job_cards, read with the
frappe_ro account. SELECT only. The live database is never modified.

The rule. job_card_items is the source of truth, as agreed: where the
process master disagrees with it, the master is updated. Where an item
code appears on several job cards with different values, the MOST RECENT
job card wins, because a material change is usually a real change rather
than a typo. Every item code with more than one distinct value is
counted and the worst are listed, so the mess is visible rather than
hidden behind the rule.

A blank in the history never overwrites a value already in the master.
"""

import frappe

IT = "`tabMES Item`"

SQL = """
select jc.child_code       as item_code,
       trim(coalesce(i.material, ''))     as material,
       trim(coalesce(i.cutting_size, '')) as cut_size,
       i.job_card_no,
       coalesce(jc.job_card_date, '1900-01-01') as job_card_date,
       i.id                as row_id
  from job_card_items i
  join job_cards jc on jc.job_card_no = i.job_card_no
 where coalesce(i.is_deleted, 0) = 0
   and trim(coalesce(jc.child_code, '')) <> ''
 order by jc.job_card_date asc, i.id asc
"""


def _is_junk(value):
    """A material or cut size made only of digits and punctuation.

    Real values in this data always carry letters, such as
    "Round Bar EN9 40 MM" or "110 MM". Values like "1" and "...."
    carry none and are not worth storing.
    """
    text = (value or "").strip()
    if not text:
        return True
    return not any(ch.isalpha() for ch in text)


def _connect():
    import pymysql

    password = frappe.conf.get("jms_mysql_password")
    if not password:
        raise RuntimeError("jms_mysql_password is not in site_config.json")
    return pymysql.connect(
        host="host.docker.internal", user="frappe_ro", password=password,
        database="jms_demo2", cursorclass=pymysql.cursors.DictCursor)


def run(apply=0, limit_report=15):
    apply = int(apply)
    limit_report = int(limit_report)

    for field in ("cut_size", "material_source"):
        if not frappe.db.has_column("MES Item", field):
            print("  MES Item has no %s column." % field)
            print("  Run mes.setup_item_cut_size.run first.")
            return

    cn = _connect()
    try:
        cur = cn.cursor()
        cur.execute(SQL)
        rows = cur.fetchall()
        cur.close()
    finally:
        cn.close()
    print("  job card item rows read: %d" % len(rows))

    # Rows arrive oldest first, so the last write per item code is the
    # most recent job card. Distinct values are counted on the way.
    latest = {}
    seen_material = {}
    seen_cut = {}
    junk_material = []
    junk_cut = []
    for r in rows:
        code = r["item_code"]
        if r["material"] and not _is_junk(r["material"]):
            seen_material.setdefault(code, set()).add(r["material"])
        if r["cut_size"] and not _is_junk(r["cut_size"]):
            seen_cut.setdefault(code, set()).add(r["cut_size"])
        cur_row = latest.setdefault(
            code, {"material": "", "cut_size": "", "job_card_no": ""})
        if r["material"]:
            if _is_junk(r["material"]):
                junk_material.append((code, r["material"]))
            else:
                cur_row["material"] = r["material"]
                cur_row["job_card_no"] = r["job_card_no"]
        if r["cut_size"]:
            if _is_junk(r["cut_size"]):
                junk_cut.append((code, r["cut_size"]))
            else:
                cur_row["cut_size"] = r["cut_size"]
                cur_row["job_card_no"] = r["job_card_no"]

    print("  item codes in the history: %d" % len(latest))

    conflicts = [(c, len(v)) for c, v in seen_material.items() if len(v) > 1]
    cut_conflicts = [(c, len(v)) for c, v in seen_cut.items() if len(v) > 1]

    mat_set = 0
    mat_changed = 0
    cut_set = 0
    cut_changed = 0
    no_item = 0
    changes = []

    for code, v in sorted(latest.items()):
        before = frappe.db.get_value(
            "MES Item", code, ["material", "cut_size"], as_dict=True)
        if before is None:
            no_item += 1
            continue

        payload = {}
        old_mat = (before.get("material") or "").strip()
        old_cut = (before.get("cut_size") or "").strip()

        if v["material"] and v["material"] != old_mat:
            payload["material"] = v["material"]
            if old_mat:
                mat_changed += 1
                changes.append((code, "material", old_mat, v["material"]))
            else:
                mat_set += 1

        if v["cut_size"] and v["cut_size"] != old_cut:
            payload["cut_size"] = v["cut_size"]
            if old_cut:
                cut_changed += 1
                changes.append((code, "cut size", old_cut, v["cut_size"]))
            else:
                cut_set += 1

        if payload and apply:
            payload["material_source"] = v["job_card_no"]
            frappe.db.set_value("MES Item", code, payload,
                                update_modified=False)

    if apply:
        frappe.db.commit()

    print("")
    print("  material %s on blank items : %d"
          % ("set" if apply else "to set", mat_set))
    print("  material %s over a different value: %d"
          % ("changed" if apply else "to change", mat_changed))
    print("  cut size %s on blank items : %d"
          % ("set" if apply else "to set", cut_set))
    print("  cut size %s over a different value: %d"
          % ("changed" if apply else "to change", cut_changed))
    print("  item codes in history with no master item: %d" % no_item)
    print("")
    print("  item codes with more than one material in history: %d"
          % len(conflicts))
    print("  item codes with more than one cut size in history: %d"
          % len(cut_conflicts))
    print("")
    print("  junk material values skipped: %d" % len(junk_material))
    print("  junk cut size values skipped: %d" % len(junk_cut))
    for label, bad in (("material", junk_material), ("cut size", junk_cut)):
        if not bad:
            continue
        shown = sorted({v for _c, v in bad})[:8]
        print("      %-9s e.g. %s" % (label, " | ".join(repr(v)
                                                       for v in shown)))

    if conflicts:
        print("\n  worst material disagreements (most recent wins):")
        for code, n in sorted(conflicts, key=lambda t: -t[1])[:limit_report]:
            vals = sorted(seen_material[code])[:3]
            print("      %-16s %d values  e.g. %s"
                  % (code, n, " | ".join(vals)))

    if changes:
        print("\n  overwriting an existing master value, first %d:"
              % limit_report)
        for code, what, old, new in changes[:limit_report]:
            print("      %-16s %-9s %r -> %r" % (code, what, old, new))

    if not apply:
        print("\n  DRY RUN. Nothing was written. Add apply=1 to write.")


def report(item_code):
    row = frappe.db.get_value(
        "MES Item", item_code,
        ["item_code", "material", "size", "cut_size", "material_source"],
        as_dict=True)
    if not row:
        print("  no MES Item %s" % item_code)
        return
    for k, v in row.items():
        print("  %-18s %r" % (k, v))
