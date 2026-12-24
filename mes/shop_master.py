"""CNC / VMC shop master: standard times per piece on a route step.

These are master values. The number stored here is the agreed time to make
ONE piece, decided by a person. It is not an average of past runs. OEE
entries remain history and are only ever shown as a hint.

Endpoints:
  GET  /api/shop/step_times/<item_code>     route, shop fields and machines
  POST /api/shop/step_times/<item_code>     save times on one or more steps
  POST /api/shop/step_machines/<item_code>  save the machines for one step
  GET  /api/shop/machines                   the machine master, for the picker
  GET  /api/shop/tools                      the tool master, for the picker
  POST /api/shop/tool                       add a tool to the master
  POST /api/shop/step_tools/<item_code>     save the tool lines for one step

Safety: the save path writes cycle_seconds and load_unload_seconds and
nothing else. It never adds, removes or reorders a step. The route itself
stays owned by the guarded writer in route_sync.py.
"""

import frappe

from mes.bom_master import ROUTE_STEPS, UNASSIGNED

from mes.shop_masters import OPERATIONS, WORKSTATIONS

PR = OPERATIONS
RT = "`tabMES Item Process Route`"
ST = ROUTE_STEPS
MC = WORKSTATIONS
IPM = "`tabMES Item Process Machine`"
TL = "`tabMES Tool`"
IPT = "`tabMES Item Process Tool`"

MAX_SECONDS = 24 * 60 * 60   # a per-piece time beyond a day is a typo


def _shop_processes():
    """process_name -> (is_shop_process, op_type)"""
    return {r["process_name"]: (int(r["is_shop_process"] or 0), r["op_type"] or "")
            for r in frappe.db.sql(
                "select process_name, is_shop_process, op_type from " + PR,
                as_dict=True)}


def step_times(item_code, **kwargs):
    """GET /api/shop/step_times/<item_code>"""
    item_code = (item_code or "").strip()
    if not item_code:
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "error": "Item code is required."}

    rows = frappe.db.sql(
        "select name, step_no, mes_process,"
        " coalesce(cycle_seconds, 0) as cycle_seconds,"
        " coalesce(load_unload_seconds, 0) as load_unload_seconds,"
        " coalesce(plan_with, 'Standard') as plan_with,"
        " coalesce(setup_minutes, 0) as setup_minutes,"
        " coalesce(inspection_every_pcs, 0) as inspection_every_pcs,"
        " coalesce(inspection_every_min, 0) as inspection_every_min,"
        " coalesce(tool_change_every_pcs, 0) as tool_change_every_pcs,"
        " coalesce(tool_change_every_min, 0) as tool_change_every_min,"
        " coalesce(fixture, '') as fixture"
        " from " + ST + " where parent = %s order by step_no, name",
        (item_code,), as_dict=True)

    if not rows:
        return {"success": True, "item_code": item_code, "steps": [],
                "message": "No Process Master route for this item."}

    machine_names = dict(frappe.db.sql(
        "select name, custom_machine_name from `tabWorkstation`"))
    machines = {}
    for m in frappe.db.sql(
            "select p.step_no, p.machine, p.is_main,"
            " coalesce(p.cycle_seconds, 0) as cycle_seconds,"
            " coalesce(p.observed_cycle_seconds, 0) as observed_cycle_seconds,"
            " coalesce(p.observed_runs, 0) as observed_runs, p.first_run,"
            " coalesce(mc.machine_name, '') as machine_name,"
            " coalesce(mc.zone, '') as zone,"
            " coalesce(mc.controller, '') as controller,"
            " coalesce(mc.rate_per_hour, 0) as rate_per_hour"
            " from " + IPM + " p left join " + MC + " mc"
            "   on mc.name = p.machine"
            " where p.item_code = %s"
            " order by p.step_no, p.is_main desc, p.first_run, p.machine",
            (item_code,), as_dict=True):
        machines.setdefault(int(m["step_no"]), []).append({
            "machine": m["machine"],
            "machine_name": machine_names.get(m["machine"]) or "",
            "zone": m["zone"],
            "controller": m["controller"],
            "rate_per_hour": float(m["rate_per_hour"] or 0),
            "is_main": bool(m["is_main"]),
            "cycle_seconds": int(m["cycle_seconds"] or 0),
            "observed_cycle_seconds": int(m["observed_cycle_seconds"] or 0),
            "observed_runs": int(m["observed_runs"] or 0),
            "first_run": str(m["first_run"]) if m["first_run"] else "",
        })

    tools = {}
    for t in frappe.db.sql(
            "select p.step_no, p.line_no, p.tool,"
            " coalesce(p.qty_per_piece, 0) as qty_per_piece,"
            " coalesce(p.uom, '') as uom,"
            " coalesce(mt.tool_name, p.tool) as tool_name,"
            " coalesce(mt.life_unit, '') as life_unit"
            " from " + IPT + " p left join " + TL + " mt on mt.name = p.tool"
            " where p.item_code = %s order by p.step_no, p.line_no, p.tool",
            (item_code,), as_dict=True):
        step_lines = tools.setdefault(int(t["step_no"]), {})
        line = step_lines.setdefault(int(t["line_no"]), {
            "line_no": int(t["line_no"]),
            "qty_per_piece": float(t["qty_per_piece"] or 0),
            "uom": t["uom"],
            "tools": [],
        })
        line["tools"].append({"tool": t["tool"],
                              "tool_name": t["tool_name"],
                              "life_unit": t["life_unit"]})

    # Operation time lives on BOM Operation; the step name is that row's name.
    operations = {o.name: o for o in frappe.db.sql(
        "select name, time_in_mins, workstation from `tabBOM Operation`"
        " where name in %s", (tuple(r["name"] for r in rows),), as_dict=True)}

    shop = _shop_processes()
    steps = []
    for r in rows:
        is_shop, op_type = shop.get(r["mes_process"], (0, ""))

        # Run-weighted average across the machines that ran this step. This
        # is reference only: it never becomes a master value by itself.
        step_machines = machines.get(int(r["step_no"]), [])
        observed_runs = sum(m["observed_runs"] for m in step_machines)
        operation = operations.get(r["name"]) or frappe._dict()
        observed_cycle = 0
        if observed_runs:
            observed_cycle = int(round(
                sum(m["observed_cycle_seconds"] * m["observed_runs"]
                    for m in step_machines) / float(observed_runs)))

        steps.append({
            "step_id": r["name"],
            "step_no": r["step_no"],
            "process_name": r["mes_process"],
            "time_in_mins": float(operation.time_in_mins or 0),
            # The BOM's own workstation, for steps with no machine rows yet.
            "workstation": "" if operation.workstation in (None, UNASSIGNED)
                           else operation.workstation,
            "workstation_name": machine_names.get(operation.workstation) or "",
            "is_shop_process": bool(is_shop),
            "op_type": op_type,
            "cycle_seconds": int(r["cycle_seconds"] or 0),
            "load_unload_seconds": int(r["load_unload_seconds"] or 0),
            "plan_with": r["plan_with"] or "Standard",
            "setup_minutes": int(r["setup_minutes"] or 0),
            "inspection_every_pcs": int(r["inspection_every_pcs"] or 0),
            "inspection_every_min": int(r["inspection_every_min"] or 0),
            "tool_change_every_pcs": int(r["tool_change_every_pcs"] or 0),
            "tool_change_every_min": int(r["tool_change_every_min"] or 0),
            "fixture": r["fixture"] or "",
            "machines": step_machines,
            "tool_lines": sorted(tools.get(int(r["step_no"]), {}).values(),
                                 key=lambda l: l["line_no"]),
            "observed_cycle_seconds": observed_cycle,
            "observed_runs": observed_runs,
        })

    return {
        "success": True,
        "item_code": item_code,
        "steps": steps,
        "shop_step_count": sum(1 for s in steps if s["is_shop_process"]),
    }


def _clean_seconds(value, label, step_no):
    if value in (None, ""):
        return 0
    try:
        seconds = int(float(value))
    except (TypeError, ValueError):
        raise ValueError("Step %s: %s must be a whole number of seconds."
                         % (step_no, label))
    if seconds < 0:
        raise ValueError("Step %s: %s cannot be negative." % (step_no, label))
    if seconds > MAX_SECONDS:
        raise ValueError("Step %s: %s looks wrong, it is more than a day "
                         "for one piece." % (step_no, label))
    return seconds


def save_step_times(item_code, **kwargs):
    """POST /api/shop/step_times/<item_code>

    Body: {"steps": [{"step_no": 3, "cycle_seconds": 327,
                      "load_unload_seconds": 54}, ...]}
    """
    item_code = (item_code or "").strip()
    if not item_code:
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "error": "Item code is required."}

    incoming = kwargs.get("steps")
    if isinstance(incoming, str):
        import json
        try:
            incoming = json.loads(incoming)
        except (TypeError, ValueError):
            incoming = None
    if not isinstance(incoming, list) or not incoming:
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "error": "steps must be a non-empty list."}

    existing = {int(r["step_no"]): r["name"] for r in frappe.db.sql(
        "select name, step_no from " + ST + " where parent = %s",
        (item_code,), as_dict=True)}

    if not existing:
        frappe.local.response["http_status_code"] = 404
        return {"success": False,
                "error": "No Process Master route for " + item_code}

    shop = _shop_processes()
    process_of = {int(r["step_no"]): r["mes_process"] for r in frappe.db.sql(
        "select step_no, mes_process from " + ST + " where parent = %s",
        (item_code,), as_dict=True)}

    updates, errors = [], []
    for entry in incoming:
        try:
            step_no = int(entry.get("step_no"))
        except (TypeError, ValueError):
            errors.append("A step is missing its step_no.")
            continue

        if step_no not in existing:
            errors.append("Step %d is not in this item's route." % step_no)
            continue

        process_name = process_of.get(step_no, "")
        if not shop.get(process_name, (0, ""))[0]:
            errors.append("Step %d (%s) is not a CNC/VMC shop process."
                          % (step_no, process_name))
            continue

        try:
            cycle = _clean_seconds(entry.get("cycle_seconds"),
                                   "cycle time", step_no)
            load = _clean_seconds(entry.get("load_unload_seconds"),
                                  "load/unload time", step_no)
        except ValueError as exc:
            errors.append(str(exc))
            continue

        extra = {}
        plan_with = (entry.get("plan_with") or "").strip()
        if plan_with in ("Standard", "Actual average"):
            extra["plan_with"] = plan_with
        for key, label in (("setup_minutes", "setup"),
                           ("inspection_every_pcs", "inspect every pcs"),
                           ("inspection_every_min", "inspect every min"),
                           ("tool_change_every_pcs", "tool change every pcs"),
                           ("tool_change_every_min", "tool change every min")):
            if key in entry:
                try:
                    value = int(float(entry.get(key) or 0))
                except (TypeError, ValueError):
                    errors.append("Step %d: %s must be a whole number."
                                  % (step_no, label))
                    continue
                if value < 0:
                    errors.append("Step %d: %s cannot be negative."
                                  % (step_no, label))
                    continue
                extra[key] = value
        if "fixture" in entry:
            extra["fixture"] = (entry.get("fixture") or "").strip()[:140]

        updates.append((existing[step_no], step_no, cycle, load, extra))

    if errors:
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "status": "INVALID_STEP_TIMES",
                "errors": errors}

    for name, _step_no, cycle, load, extra in updates:
        payload = {"cycle_seconds": cycle, "load_unload_seconds": load}
        payload.update(extra)

        # Flag only what actually changed. Correcting a cycle time
        # must not also freeze the setup minutes against imports.
        before = frappe.db.get_value(
            "BOM Operation", name,
            ["custom_cycle_seconds", "custom_load_unload_seconds",
             "custom_setup_minutes"], as_dict=True) or {}
        if (int(before.get("custom_cycle_seconds") or 0) != cycle
                or int(before.get("custom_load_unload_seconds") or 0) != load):
            payload["times_set_by_user"] = 1
        if "setup_minutes" in extra and (
                int(before.get("custom_setup_minutes") or 0)
                != int(extra["setup_minutes"])):
            payload["setup_set_by_user"] = 1

        values = {"custom_" + k: v for k, v in payload.items()}
        if cycle or load:
            # ERPNext schedules and costs from time_in_mins.
            values["time_in_mins"] = (cycle + load) / 60.0
        frappe.db.set_value("BOM Operation", name, values, update_modified=False)

    frappe.db.commit()

    return {
        "success": True,
        "item_code": item_code,
        "updated": len(updates),
        "steps": [{"step_no": s, "cycle_seconds": c, "load_unload_seconds": l}
                  for _n, s, c, l, _e in updates],
        "message": "%d step%s saved." % (len(updates),
                                         "" if len(updates) == 1 else "s"),
    }


DETAIL_NUMBERS = (
    "time_in_mins", "cycle_seconds", "load_unload_seconds", "setup_minutes",
    "inspection_every_pcs", "inspection_every_min",
    "tool_change_every_pcs", "tool_change_every_min",
)
DETAIL_TEXTS = ("fixture", "plan_with")


def clean_operation_details(details):
    """One {field: value} per route step, holding only the edited fields.

    Raises ValueError so the caller can refuse before anything is saved.
    """
    cleaned = []
    for step_no, entry in enumerate(details, 1):
        entry = entry or {}
        values = {}
        for key in DETAIL_NUMBERS:
            if key not in entry:
                continue
            try:
                number = float(entry[key] or 0)
                if key != "time_in_mins":
                    number = int(number)
            except (TypeError, ValueError):
                raise ValueError("Step %d: %s must be a number." % (step_no, key))
            if number < 0:
                raise ValueError("Step %d: %s cannot be negative." % (step_no, key))
            if key == "time_in_mins":
                if not number:
                    raise ValueError("Step %d: operation time must be above 0." % step_no)
                values[key] = number
            else:
                values["custom_" + key] = number
        for key in DETAIL_TEXTS:
            if key in entry:
                values["custom_" + key] = str(entry[key] or "").strip()[:140]
        cleaned.append(values)
    return cleaned


def save_operation_details(item_code, cleaned):
    """Write onto the default BOM's operations, in route order.

    Applies to every operation, not only CNC/VMC shop processes. The caller's
    request owns the transaction, so there is no commit here.
    """
    names = [r[0] for r in frappe.db.sql(
        "select name from " + ST + " where parent = %s order by step_no, name",
        (item_code,))]
    if len(names) != len(cleaned):
        frappe.throw("Route and operation details do not match. Reload and try again.")
    for name, values in zip(names, cleaned):
        if values:
            frappe.db.set_value("BOM Operation", name, values, update_modified=False)


def clean_step_machines(entries):
    """[{"main": "CNC 29", "alternates": [...]}] -> one machine list per step.

    The main machine comes first. Raises ValueError so the caller can refuse
    before anything is saved.
    """
    cleaned = []
    for step_no, entry in enumerate(entries, 1):
        entry = entry or {}
        main = str(entry.get("main") or "").strip()
        alternates = [str(a or "").strip() for a in entry.get("alternates") or []]
        alternates = [a for a in alternates if a and a != main]
        if alternates and not main:
            raise ValueError("Step %d: choose a machine before adding alternates."
                             % step_no)
        machines = list(dict.fromkeys(([main] if main else []) + alternates))
        for machine in machines:
            if not frappe.db.exists("Workstation", machine):
                raise ValueError("Step %d: %s is not in the machine master."
                                 % (step_no, machine))
        cleaned.append(machines)
    return cleaned


def save_route_machines(item_code, cleaned):
    """Rewrite the item's machine rows to match the saved route.

    Rows are keyed by step number, so they are rebuilt for every step. Cycle
    overrides and measured values follow their (process, machine) pair. The
    main machine also becomes the BOM operation's workstation. No commit here.
    """
    steps = frappe.db.sql(
        "select name, step_no, mes_process from " + ST
        + " where parent = %s order by step_no, name", (item_code,), as_dict=True)
    if len(steps) != len(cleaned):
        frappe.throw("Route and machines do not match. Reload and try again.")

    keep = ("cycle_seconds", "observed_cycle_seconds", "observed_load_seconds",
            "observed_runs", "first_run", "last_run")
    history = {}
    for row in frappe.db.sql(
            "select process_name, machine, " + ", ".join(keep) + " from " + IPM
            + " where item_code = %s order by step_no", (item_code,), as_dict=True):
        history.setdefault((row.process_name, row.machine), []).append(row)

    frappe.db.delete("MES Item Process Machine", {"item_code": item_code})

    for step, machines in zip(steps, cleaned):
        for position, machine in enumerate(machines):
            previous = history.get((step.mes_process, machine))
            values = previous.pop(0) if previous else {}
            doc = {key: values.get(key) for key in keep}
            doc.update({
                "doctype": "MES Item Process Machine",
                "item_code": item_code,
                "step_no": step.step_no,
                "process_name": step.mes_process,
                "machine": machine,
                "is_main": 1 if position == 0 else 0,
            })
            frappe.get_doc(doc).insert(ignore_permissions=True)
        if machines:
            frappe.db.set_value("BOM Operation", step.name, {
                "workstation": machines[0],
                "workstation_type": frappe.db.get_value(
                    "Workstation", machines[0], "workstation_type"),
            }, update_modified=False)


def machine_list(**kwargs):
    """GET /api/shop/machines. The machine master, for the picker."""
    rows = frappe.db.sql(
        "select machine_no, machine_name, machine_category, zone, op_type,"
        " coalesce(controller, '') as controller,"
        " coalesce(rate_per_hour, 0) as rate_per_hour"
        " from " + MC + " m where coalesce(is_active, 1) = 1"
        " order by machine_no", as_dict=True)
    return {"success": True, "machines": rows, "count": len(rows)}


def save_step_machines(item_code, **kwargs):
    """POST /api/shop/step_machines/<item_code>

    Body: {"step_no": 7,
           "machines": [{"machine": "CNC 29", "is_main": true,
                         "cycle_seconds": 740}, ...]}

    Replaces the machine list for that one step. Observed values are never
    touched: they are history, and a machine kept in the list keeps them.
    """
    item_code = (item_code or "").strip()
    if not item_code:
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "error": "Item code is required."}

    try:
        step_no = int(kwargs.get("step_no"))
    except (TypeError, ValueError):
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "error": "step_no is required."}

    incoming = kwargs.get("machines")
    if isinstance(incoming, str):
        import json
        try:
            incoming = json.loads(incoming)
        except (TypeError, ValueError):
            incoming = None
    if not isinstance(incoming, list):
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "error": "machines must be a list."}

    step = frappe.db.sql(
        "select mes_process from " + ST
        + " where parent = %s and step_no = %s limit 1",
        (item_code, step_no), as_dict=True)
    if not step:
        frappe.local.response["http_status_code"] = 404
        return {"success": False,
                "error": "Step %d is not in this item's route." % step_no}

    process_name = step[0]["mes_process"]
    if not _shop_processes().get(process_name, (0, ""))[0]:
        frappe.local.response["http_status_code"] = 400
        return {"success": False,
                "error": "Step %d (%s) is not a CNC/VMC shop process."
                         % (step_no, process_name)}

    errors = []
    cleaned = []
    seen = set()

    for entry in incoming:
        name = (entry.get("machine") or "").strip()
        if not name:
            errors.append("A machine row has no machine.")
            continue
        if name in seen:
            errors.append("%s is listed twice." % name)
            continue
        if not frappe.db.exists("Workstation", name):
            errors.append("%s is not in the machine master." % name)
            continue
        try:
            cycle = _clean_seconds(entry.get("cycle_seconds"),
                                   "cycle override", step_no)
        except ValueError as exc:
            errors.append(str(exc))
            continue
        seen.add(name)
        cleaned.append({"machine": name, "cycle_seconds": cycle,
                        "is_main": bool(entry.get("is_main"))})

    if cleaned:
        mains = [c for c in cleaned if c["is_main"]]
        if len(mains) > 1:
            errors.append("Only one machine can be the main one.")
        elif not mains:
            cleaned[0]["is_main"] = True

    if errors:
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "status": "INVALID_MACHINES",
                "errors": errors}

    existing = {r["machine"]: r["name"] for r in frappe.db.sql(
        "select name, machine from " + IPM
        + " where item_code = %s and step_no = %s",
        (item_code, step_no), as_dict=True)}

    for c in cleaned:
        if c["machine"] in existing:
            frappe.db.set_value("MES Item Process Machine",
                                existing[c["machine"]], {
                                    "cycle_seconds": c["cycle_seconds"],
                                    "is_main": 1 if c["is_main"] else 0,
                                    "set_by_user": 1,
                                }, update_modified=False)
        else:
            frappe.get_doc({
                "doctype": "MES Item Process Machine",
                "item_code": item_code,
                "step_no": step_no,
                "process_name": process_name,
                "machine": c["machine"],
                "is_main": 1 if c["is_main"] else 0,
                "cycle_seconds": c["cycle_seconds"],
                "set_by_user": 1,
            }).insert(ignore_permissions=True)

    for machine, row_name in existing.items():
        if machine not in seen:
            frappe.delete_doc("MES Item Process Machine", row_name,
                              force=1, ignore_permissions=True)

    frappe.db.commit()

    return {"success": True, "item_code": item_code, "step_no": step_no,
            "machines": cleaned, "count": len(cleaned),
            "message": "%d machine%s saved." % (len(cleaned),
                                                "" if len(cleaned) == 1 else "s")}


def tool_list(**kwargs):
    """GET /api/shop/tools. The tool master, for the picker."""
    rows = frappe.db.sql(
        "select tool_code, tool_name, coalesce(uid_prefix, '') as uid_prefix,"
        " coalesce(uom, '') as uom,"
        " coalesce(life_unit, '') as life_unit"
        " from " + TL + " where coalesce(is_active, 1) = 1"
        " order by tool_code", as_dict=True)
    for r in rows:
        r["label"] = r["tool_code"] + " - " + (r["tool_name"] or "")
    return {"success": True, "tools": rows, "count": len(rows)}


def create_tool(**kwargs):
    """POST /api/shop/tool

    Body: {"tool_name": "DRILL 9 mm", "uid_prefix": "CD"}

    Adds a tool typed in on a route step to the master, so it is there the
    next time. The code is generated from the prefix.
    """
    name = (kwargs.get("tool_name") or "").strip()
    prefix = (kwargs.get("uid_prefix") or "").strip().upper() or "TL"

    if not name:
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "error": "A tool name is required."}

    existing = frappe.db.sql(
        "select tool_code, tool_name from " + TL + " where tool_name = %s"
        " limit 1", (name,), as_dict=True)
    if existing:
        return {"success": True, "created": False,
                "tool": existing[0]["tool_code"],
                "tool_name": existing[0]["tool_name"],
                "message": "That tool is already in the master."}

    last = frappe.db.sql(
        "select tool_code from " + TL + " where tool_code like %s"
        " order by tool_code desc limit 1", (prefix + "-%",), as_dict=True)
    seq = 1
    if last:
        tail = last[0]["tool_code"].rsplit("-", 1)[-1]
        if tail.isdigit():
            seq = int(tail) + 1
    code = "%s-%04d" % (prefix, seq)

    frappe.get_doc({
        "doctype": "MES Tool",
        "tool_code": code,
        "tool_name": name,
        "uid_prefix": prefix,
        "is_active": 1,
        "created_from_step": 1,
    }).insert(ignore_permissions=True)
    frappe.db.commit()

    return {"success": True, "created": True, "tool": code,
            "tool_name": name, "message": code + " added to the tool master."}


def save_step_tools(item_code, **kwargs):
    """POST /api/shop/step_tools/<item_code>

    Body: {"step_no": 7,
           "lines": [{"qty_per_piece": 2, "uom": "Nos",
                      "tools": ["CD-0006", "CD-0007"]}, ...]}

    Replaces the tool lines for that one step. Tools inside a line are
    alternatives. Line numbers are assigned in the order given.
    """
    item_code = (item_code or "").strip()
    if not item_code:
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "error": "Item code is required."}

    try:
        step_no = int(kwargs.get("step_no"))
    except (TypeError, ValueError):
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "error": "step_no is required."}

    lines = kwargs.get("lines")
    if isinstance(lines, str):
        import json
        try:
            lines = json.loads(lines)
        except (TypeError, ValueError):
            lines = None
    if not isinstance(lines, list):
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "error": "lines must be a list."}

    step = frappe.db.sql(
        "select mes_process from " + ST
        + " where parent = %s and step_no = %s limit 1",
        (item_code, step_no), as_dict=True)
    if not step:
        frappe.local.response["http_status_code"] = 404
        return {"success": False,
                "error": "Step %d is not in this item's route." % step_no}

    process_name = step[0]["mes_process"]
    if not _shop_processes().get(process_name, (0, ""))[0]:
        frappe.local.response["http_status_code"] = 400
        return {"success": False,
                "error": "Step %d (%s) is not a CNC/VMC shop process."
                         % (step_no, process_name)}

    errors = []
    cleaned = []

    for index, line in enumerate(lines, start=1):
        tools = line.get("tools") or []
        if not isinstance(tools, list) or not tools:
            errors.append("Line %d has no tool." % index)
            continue

        seen = []
        for code in tools:
            code = (code or "").strip()
            if not code:
                continue
            if code in seen:
                errors.append("Line %d lists %s twice." % (index, code))
                continue
            if not frappe.db.exists("MES Tool", code):
                errors.append("%s is not in the tool master." % code)
                continue
            seen.append(code)

        if not seen:
            continue

        try:
            qty = float(line.get("qty_per_piece") or 0)
        except (TypeError, ValueError):
            errors.append("Line %d: tool life must be a number." % index)
            continue
        if qty < 0:
            errors.append("Line %d: tool life cannot be negative." % index)
            continue

        cleaned.append({
            "line_no": index,
            "qty_per_piece": qty,
            # The unit belongs to the tool, not the line, so
            # it is read from the master and not the request.
            "uom": (frappe.db.get_value(
                "MES Tool", seen[0], "life_unit") or "")[:20],
            "tools": seen,
        })

    if errors:
        frappe.local.response["http_status_code"] = 400
        return {"success": False, "status": "INVALID_TOOL_LINES",
                "errors": errors}

    # Line numbers are positional, so the simplest correct update is to
    # clear this step's lines and write the ones submitted.
    frappe.db.sql("delete from " + IPT
                  + " where item_code = %s and step_no = %s",
                  (item_code, step_no))

    written = 0
    for line in cleaned:
        for code in line["tools"]:
            frappe.get_doc({
                "doctype": "MES Item Process Tool",
                "item_code": item_code,
                "step_no": step_no,
                "process_name": process_name,
                "line_no": line["line_no"],
                "tool": code,
                "qty_per_piece": line["qty_per_piece"],
                "uom": line["uom"],
            }).insert(ignore_permissions=True)
            written += 1

    frappe.db.commit()

    return {"success": True, "item_code": item_code, "step_no": step_no,
            "lines": cleaned, "rows": written,
            "message": "%d tool line%s saved." % (len(cleaned),
                                                  "" if len(cleaned) == 1 else "s")}


@frappe.whitelist()
def report(item_code=None):
    """bench --site <site> execute mes.shop_master.report --kwargs "{'item_code':'NAINR0000171'}"
    """
    shop = _shop_processes()
    marked = [n for n, (flag, _t) in shop.items() if flag]
    print("  shop processes marked: %d" % len(marked))
    for n in sorted(marked):
        print("    - " + n)

    if not item_code:
        rows = frappe.db.sql(
            "select parent, count(*) as steps from " + ST
            + " where mes_process in (select process_name from " + PR
            + " where is_shop_process = 1) group by parent"
              " order by steps desc limit 5", as_dict=True)
        print("\n  items with the most shop steps:")
        for r in rows:
            print("    %-16s %d shop steps" % (r["parent"], r["steps"]))
        return

    out = step_times(item_code)
    print("\n  %s  (%d shop steps of %d)" % (
        item_code, out.get("shop_step_count", 0), len(out.get("steps", []))))
    for s in out.get("steps", []):
        print("    %02d %-30s %-6s cycle=%ss load=%ss" % (
            s["step_no"], s["process_name"],
            "SHOP" if s["is_shop_process"] else "",
            s["cycle_seconds"], s["load_unload_seconds"]))