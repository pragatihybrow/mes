import frappe
import pymysql


def _src():
    return pymysql.connect(
        host="host.docker.internal",
        port=3306,
        user="frappe_ro",
        password=frappe.conf.jms_mysql_password,
        database="jms_demo2",
        cursorclass=pymysql.cursors.DictCursor,
    )


def import_processes():

    conn = _src()
    try:
        cur = conn.cursor()
        cur.execute("SELECT id, process_name FROM processes ORDER BY id")
        rows = cur.fetchall()
        cur.execute("SELECT process_name, default_days FROM process_default_days")
        days = {r["process_name"]: r["default_days"] for r in cur.fetchall()}
    finally:
        conn.close()

    created = updated = unchanged = 0
    for r in rows:
        name = r["process_name"]
        d = days.get(name) or 0
        if frappe.db.exists("MES Process", name):
            doc = frappe.get_doc("MES Process", name)
            if doc.legacy_id != r["id"] or doc.default_days != d:
                doc.legacy_id = r["id"]
                doc.default_days = d
                doc.save()
                updated += 1
            else:
                unchanged += 1
        else:
            frappe.get_doc({
                "doctype": "MES Process",
                "process_name": name,
                "legacy_id": r["id"],
                "default_days": d,
            }).insert()
            created += 1

    frappe.db.commit()
    unmatched = sorted(set(days) - {r["process_name"] for r in rows})
    print("source processes:", len(rows))
    print("created:", created, "updated:", updated, "unchanged:", unchanged)
    print("MES Process total:", frappe.db.count("MES Process"))
    print("default_days with no matching process:", unmatched)



def import_items(limit=None):
    conn = _src()
    try:
        cur = conn.cursor()
        q = "SELECT item_code, item_description, item_type, make_default, material, size, part_name FROM items ORDER BY item_code"
        if limit:
            cur.execute(q + " LIMIT %s", (int(limit),))
        else:
            cur.execute(q)
        rows = cur.fetchall()
    finally:
        conn.close()

    created = updated = unchanged = 0
    for i, r in enumerate(rows, 1):
        code = r["item_code"]
        values = {
            "item_description": r["item_description"],
            "item_type": r["item_type"] or "PART",
            "make_default": r["make_default"],
            "material": r["material"],
            "size": r["size"],
            "part_name": r["part_name"],
        }
        if frappe.db.exists("MES Item", code):
            doc = frappe.get_doc("MES Item", code)
            if [k for k, v in values.items() if (doc.get(k) or None) != (v or None)]:
                doc.update(values)
                doc.save()
                updated += 1
            else:
                unchanged += 1
        else:
            frappe.get_doc(dict(doctype="MES Item", item_code=code, **values)).insert()
            created += 1
        if i % 2000 == 0:
            frappe.db.commit()
            print("...", i, "of", len(rows))

    frappe.db.commit()
    print("source items:", len(rows))
    print("created:", created, "updated:", updated, "unchanged:", unchanged)
    print("MES Item total:", frappe.db.count("MES Item"))


def import_routes(limit=None):
    conn = _src()
    try:
        cur = conn.cursor()
        cur.execute("SELECT id, item_code, step_no, process_id FROM item_processes ORDER BY item_code, step_no")
        rows = cur.fetchall()
    finally:
        conn.close()

    proc_by_id = {d.legacy_id: d.name for d in frappe.get_all("MES Process", fields=["name", "legacy_id"])}

    routes = {}
    for r in rows:
        routes.setdefault(r["item_code"], []).append(r)

    codes = sorted(routes)
    if limit:
        codes = codes[: int(limit)]

    created = updated = unchanged = 0
    missing_item = []
    missing_process = set()

    for i, code in enumerate(codes, 1):
        steps = []
        ok = True
        for r in routes[code]:
            pname = proc_by_id.get(r["process_id"])
            if not pname:
                missing_process.add(r["process_id"])
                ok = False
                break
            steps.append({"step_no": r["step_no"], "mes_process": pname, "legacy_id": r["id"]})
        if not ok:
            continue
        if not frappe.db.exists("MES Item", code):
            missing_item.append(code)
            continue

        if frappe.db.exists("MES Item Process Route", code):
            doc = frappe.get_doc("MES Item Process Route", code)
            current = [(s.step_no, s.mes_process, s.legacy_id) for s in doc.steps]
            wanted = [(s["step_no"], s["mes_process"], s["legacy_id"]) for s in steps]
            if current != wanted:
                doc.set("steps", steps)
                doc.num_steps = len(steps)
                doc.save()
                updated += 1
            else:
                unchanged += 1
        else:
            frappe.get_doc({
                "doctype": "MES Item Process Route",
                "item": code,
                "num_steps": len(steps),
                "steps": steps,
            }).insert()
            created += 1
        if i % 1000 == 0:
            frappe.db.commit()
            print("...", i, "of", len(codes))

    frappe.db.commit()
    print("source route rows:", len(rows))
    print("distinct items with routes:", len(routes))
    print("created:", created, "updated:", updated, "unchanged:", unchanged)
    print("skipped, item not found:", len(missing_item), missing_item[:10])
    print("skipped, unknown process id:", sorted(missing_process))
    print("route total:", frappe.db.count("MES Item Process Route"))
    print("step total:", frappe.db.count("MES Item Process Route Step"))

TEST_JOB_CARDS = ["0000119362", "0000118048", "0000112534", "0000112398", "0000112615", "0000112646"]

CARD_FIELDS = ["job_card_no", "child_code", "parent_code", "assembly_name", "so_no", "work_order_no",
               "customer_name", "so_date", "job_card_date", "work_order_date", "wo_delivery_date",
               "so_delivery_date", "final_status", "erp_status", "so_report_qty", "so_date_csv_verified"]

ITEM_FIELDS = ["item_name", "material", "size", "part", "dia", "length", "cutting_size", "so_qty",
               "job_card_qty", "actual_qty", "pending_qty", "rejected_qty", "hold_qty", "revoked_qty",
               "merged_qty", "rework_qty", "advance_stock", "wip_status", "wip_stage_days", "total_days",
               "remaining_days", "delivery_date", "rejection_reason", "rm_hold_reason", "hold_reason",
               "remarks", "is_priority", "is_auto_oee", "is_deleted", "deleted_by", "deleted_at",
               "delete_reason"]


def import_job_cards(job_card_nos=None):
    codes = list(job_card_nos or TEST_JOB_CARDS)
    ph = ",".join(["%s"] * len(codes))
    conn = _src()
    try:
        cur = conn.cursor()
        cur.execute("SELECT * FROM job_cards WHERE job_card_no IN (" + ph + ")", codes)
        cards = cur.fetchall()
        cur.execute("SELECT * FROM job_card_items WHERE job_card_no IN (" + ph + ") ORDER BY id", codes)
        items = cur.fetchall()
    finally:
        conn.close()

    by_card = {}
    for r in items:
        by_card.setdefault(r["job_card_no"], []).append(r)

    created = replaced = 0
    missing_item = []
    for c in cards:
        no = c["job_card_no"]
        if c["child_code"] and not frappe.db.exists("MES Item", c["child_code"]):
            missing_item.append((no, c["child_code"]))
            continue
        if frappe.db.exists("MES Job Card", no):
            frappe.delete_doc("MES Job Card", no, force=1, ignore_permissions=True)
            replaced += 1
        else:
            created += 1
        doc = frappe.get_doc(dict(doctype="MES Job Card", legacy_id=c["id"],
                                  **{f: c[f] for f in CARD_FIELDS}))
        for r in by_card.get(no, []):
            row = {f: r[f] for f in ITEM_FIELDS}
            row["legacy_id"] = r["id"]
            doc.append("items", row)
        doc.insert()

    frappe.db.commit()
    print("requested:", len(codes), " found in source:", len(cards), " source items:", len(items))
    print("created:", created, "replaced:", replaced)
    print("skipped, child_code not in MES Item:", missing_item)
    print("MES Job Card total:", frappe.db.count("MES Job Card"))
    print("MES Job Card Item total:", frappe.db.count("MES Job Card Item"))


def verify_execution_routes(job_card_nos=None):
    from mes.route_rules import build_execution_route, child_c_policy, process_key
    codes = list(job_card_nos or TEST_JOB_CARDS)
    ph = ",".join(["%s"] * len(codes))
    conn = _src()
    try:
        cur = conn.cursor()
        cur.execute("SELECT job_card_no, process_name FROM job_card_process_days "
                    "WHERE job_card_no IN (" + ph + ") ORDER BY job_card_no, id", codes)
        rows = cur.fetchall()
    finally:
        conn.close()

    actual = {}
    for r in rows:
        actual.setdefault(r["job_card_no"], []).append(r["process_name"])

    ok = differ = skipped = 0
    for no in codes:
        card = frappe.get_doc("MES Job Card", no)
        if not frappe.db.exists("MES Item Process Route", card.child_code):
            print("SKIP    " + no + "  no route for " + str(card.child_code))
            skipped += 1
            continue
        route = frappe.get_doc("MES Item Process Route", card.child_code)
        steps = [s.mes_process for s in route.steps]
        names = [i.item_name for i in card.items if not i.is_deleted]
        try:
            cc = child_c_policy(names)
        except ValueError as e:
            print("SKIP    " + no + "  " + str(e))
            skipped += 1
            continue
        want = build_execution_route(steps, child_c=cc)
        have = actual.get(no, [])
        same = [process_key(x) for x in want] == [process_key(x) for x in have]
        print(("MATCH   " if same else "DIFFER  ") + no + "  child_c=" + str(cc)
              + "  frappe=" + str(len(want)) + " flask=" + str(len(have)))
        if same:
            ok += 1
        else:
            differ += 1
            print("   frappe :", want)
            print("   flask  :", have)
    print("match:", ok, " differ:", differ, " skipped:", skipped)


PD_FIELDS = ["process_name", "days", "is_completed", "lead_date", "end_date", "in_time",
             "out_time", "actual_days", "is_subcontract", "vendor_name",
             "subcontract_lead_days", "subcontract_start_date", "subcontract_expected_date"]


def import_process_days(job_card_nos=None):
    codes = list(job_card_nos or TEST_JOB_CARDS)
    ph = ",".join(["%s"] * len(codes))
    conn = _src()
    try:
        cur = conn.cursor()
        cur.execute("SELECT * FROM job_card_process_days WHERE job_card_no IN ("
                    + ph + ") ORDER BY job_card_no, id", codes)
        rows = cur.fetchall()
    finally:
        conn.close()

    for n in frappe.get_all("MES Job Card Process Day",
                            filters={"job_card": ["in", codes]}, pluck="name"):
        frappe.delete_doc("MES Job Card Process Day", n, force=1, ignore_permissions=True)

    created = skipped = 0
    for r in rows:
        if not frappe.db.exists("MES Job Card", r["job_card_no"]):
            skipped += 1
            continue
        d = {f: r[f] for f in PD_FIELDS}
        d["doctype"] = "MES Job Card Process Day"
        d["job_card"] = r["job_card_no"]
        d["legacy_id"] = r["id"]
        frappe.get_doc(d).insert()
        created += 1

    frappe.db.commit()
    print("source stage rows:", len(rows))
    print("created:", created, " skipped:", skipped)
    print("total in Frappe:", frappe.db.count("MES Job Card Process Day"))
    for c in codes:
        rs = frappe.get_all("MES Job Card Process Day", filters={"job_card": c},
                            fields=["process_name"], order_by="legacy_id")
        print(c, "->", " | ".join(x.process_name for x in rs))

BOM_FIELDS = (
    "id, bom_no, parent_code, child_code, sr_no, make_buy, "
    "is_alternate, quantity, uom, cutting_size"
)


def import_bom_links(limit=None):
    """Copy bom_links from the live MySQL. SELECT only."""
    conn = _src()
    try:
        with conn.cursor() as cur:
            sql = "select " + BOM_FIELDS + " from bom_links order by id"
            if limit:
                sql += " limit %s"
                cur.execute(sql, (int(limit),))
            else:
                cur.execute(sql)
            rows = cur.fetchall()
    finally:
        conn.close()

    created = 0
    unchanged = 0
    for r in rows:
        name = "{}::{}".format(r["parent_code"], r["child_code"])
        if frappe.db.exists("MES BOM Link", name):
            unchanged += 1
            continue
        frappe.get_doc({
            "doctype": "MES BOM Link",
            "bom_no": r["bom_no"],
            "parent_code": r["parent_code"],
            "child_code": r["child_code"],
            "sr_no": r["sr_no"],
            "make_buy": r["make_buy"],
            "is_alternate": 1 if r["is_alternate"] else 0,
            "quantity": float(r["quantity"] or 0),
            "uom": r["uom"],
            "cutting_size": r["cutting_size"],
            "legacy_id": r["id"],
        }).insert(ignore_permissions=True)
        created += 1
        if created % 2000 == 0:
            frappe.db.commit()
            print("  inserted", created)

    frappe.db.commit()
    print("source rows:", len(rows))
    print("created:", created, " unchanged:", unchanged)
    print("MES BOM Link total:", frappe.db.count("MES BOM Link"))
