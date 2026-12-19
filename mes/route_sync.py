"""Guarded master route edit and job card synchronisation.

Port of services/process_route_sync.py from the Flask server (256 lines,
15,444 bytes), including the R1 preserve_active hotfix that exists only on the
server and not in the GitHub repo.

Caller owns the transaction. Frappe wraps each request in one and rolls back on
an unhandled exception, so this module never commits.

Table mapping:
    items                    -> `tabMES Item`
    processes                -> `tabMES Process`              (name == process_name)
    item_processes           -> `tabMES Item Process Route`   (name == item_code)
                              + `tabMES Item Process Route Step`
    job_cards                -> `tabMES Job Card`
    job_card_items           -> `tabMES Job Card Item`        (child of MES Job Card)
    job_card_process_days    -> `tabMES Job Card Process Day` (standalone, job_card Link)
    process_default_days     -> `tabMES Process`.default_days
    process_master_change_log-> `tabMES Process Master Change Log`

Two deviations from the Flask original, both deliberate and documented:

1. Row ordering. MySQL ordered execution rows by auto-increment `id`. Frappe
   names are hashes, so order is `legacy_id` first for imported rows, then
   `creation` then `name` for rows created here. That reproduces insertion
   order.

2. check_dependencies finds nothing today. The Flask version scans the live
   schema for tables referencing job card ids (cutting_plans, dispatch tables
   and so on). None of those modules are migrated yet, so the scan returns an
   empty set and the guard is a no-op. It is ported in full so that it starts
   protecting automatically as those tables arrive. Until then, this is a
   known gap, not an oversight.
"""

import json
import re

import frappe

from mes.route_rules import (
    RouteError,
    build_execution_route,
    child_c_policy,
    incoming_process_name,
    process_key,
    strict_key as key,
)

IT = "`tabMES Item`"
PR = "`tabMES Process`"
RT = "`tabMES Item Process Route`"
ST = "`tabMES Item Process Route Step`"
JC = "`tabMES Job Card`"
JI = "`tabMES Job Card Item`"
PD = "`tabMES Job Card Process Day`"
CL = "`tabMES Process Master Change Log`"

# Reproduces MySQL auto-increment ordering across imported and new rows.
PD_ORDER = "order by (legacy_id is null), legacy_id, creation, name"

REQUIRED_TABLES = (
    "tabMES Item",
    "tabMES Process",
    "tabMES Item Process Route",
    "tabMES Item Process Route Step",
    "tabMES Job Card",
    "tabMES Job Card Item",
    "tabMES Job Card Process Day",
    "tabMES Process Master Change Log",
)


# --------------------------------------------------------------------------
# pure helpers, mirroring the Flask originals
# --------------------------------------------------------------------------

def keys(names):
    return tuple(process_key(x) for x in names)


def validate(names):
    if not isinstance(names, (tuple, list)) or not names:
        raise RouteError("A nonempty Process Master route is required.")
    if any(not isinstance(n, str) or not n.strip() or len(n.strip()) > 100 for n in names):
        raise RouteError("Invalid process name (blank or longer than 100 characters).")
    names = tuple(n.strip() for n in names)
    identities = {}
    for name in names:
        k = key(name)
        identity = process_key(name)
        if not k or (k in identities and identities[k] != identity):
            raise RouteError("Invalid or ambiguous process name.")
        identities[k] = identity
    return names


def desired_for(code, names, item_names):
    if not names:
        return ()
    return tuple(build_execution_route(list(names), child_c=child_c_policy(item_names)))


def protected(row):
    return bool(
        row.get("is_completed")
        or row.get("is_subcontract")
        or row.get("vendor_name")
        or row.get("subcontract_lead_days")
        or any(
            row.get(k) is not None
            for k in (
                "in_time", "out_time", "end_date", "actual_days", "lead_date",
                "subcontract_start_date", "subcontract_expected_date",
            )
        )
    )


def plan_suffix(old, new, rows, items, status, *, preserve_active=False):
    """Pure plan: exact common prefix preserved; never move or rename a row."""
    if str(status or "").casefold() == "completed":
        return {"status": "historical"}

    actual = keys(r["process_name"] for r in rows)
    target = keys(new)
    if actual == target:
        return {"status": "match"}
    if not old or actual != keys(old):
        return {"status": "legacy_mismatch"}
    if str(status or "").casefold() != "pending" or not items:
        raise RouteError("Only Pending JCs with active items can be synchronized in V1.")

    # R1 hotfix: keep started JC execution routes on their original sequence.
    # Only defer with positive execution evidence, not arbitrary guard failures.
    if preserve_active:
        execution_stages = set(actual) - {"drawing", "raw material"}
        qty_fields = ("actual_qty", "rejected_qty", "hold_qty",
                      "revoked_qty", "merged_qty", "rework_qty")
        started_item = any(
            process_key(r.get("wip_status")) in execution_stages
            or any(r.get(k) for k in qty_fields)
            for r in items
        )
        started_stage = any(
            process_key(r["process_name"]) in execution_stages
            and (r.get("is_completed") or r.get("in_time") is not None
                 or r.get("out_time") is not None)
            for r in rows
        )
        if started_item or started_stage:
            return {"status": "active_preserved"}

    if any(
        process_key(r.get("wip_status")) not in ("drawing", "raw material")
        or any(r.get(k) for k in ("actual_qty", "rejected_qty", "hold_qty",
                                  "revoked_qty", "merged_qty", "rework_qty"))
        for r in items
    ):
        raise RouteError("Manufacturing WIP or execution quantities exist.")

    if len(set(map(key, actual))) != len(actual) or len(set(map(key, target))) != len(target):
        raise RouteError("Repeated execution stages require occurrence-aware migration.")

    if any(protected(r) for r in rows
           if process_key(r["process_name"]) not in ("drawing", "raw material")):
        raise RouteError("Manufacturing execution or planning metadata exists.")

    prefix = 0
    for a, b in zip(actual, target):
        if a != b:
            break
        prefix += 1

    if prefix < 2 or any(protected(r) for r in rows[prefix:]):
        raise RouteError("The changed suffix contains a protected stage.")

    if "cutting" in actual[prefix:] or "cutting" in target[prefix:]:
        raise RouteError(
            "Cutting addition/removal/repositioning requires Cutting Plan integration."
        )

    return {
        "status": "sync",
        "prefix": prefix,
        "delete_ids": [r["name"] for r in rows[prefix:]],
        "new_suffix": tuple(new[prefix:]),
    }


# --------------------------------------------------------------------------
# schema guards
# --------------------------------------------------------------------------

def read(sql, args=(), for_update=False):
    if for_update:
        sql = sql + " for update"
    return frappe.db.sql(sql, args, as_dict=True)


def identifier(s):
    return "`" + s.replace("`", "``") + "`"


def dependency_columns():
    """Scan the live schema for tables referencing job card rows.

    None of the dependent modules (cutting plans, dispatch, traceability) are
    migrated yet, so today this returns {}. Kept in full so the guard engages
    automatically once they are.
    """
    result = {}
    rows = frappe.db.sql(
        """select c.TABLE_NAME as t, c.COLUMN_NAME as c
           from information_schema.COLUMNS c
           join information_schema.TABLES t
             on t.TABLE_SCHEMA = c.TABLE_SCHEMA and t.TABLE_NAME = c.TABLE_NAME
           where c.TABLE_SCHEMA = database() and t.TABLE_TYPE = 'BASE TABLE'
             and c.COLUMN_NAME in ('job_card_no','source_job_card_no','job_card_item_id',
                 'source_item_id','process_day_id','source_process_day_id',
                 'old_process_id','next_process_id')""",
        as_dict=True,
    )
    for r in rows:
        result.setdefault(r["t"], set()).add(r["c"])
    return result


EXCLUDE = {
    "tabMES Job Card", "tabMES Job Card Item", "tabMES Job Card Process Day",
    "tabMES Job Card Upload Review", "tabMES Process Master Route Draft",
}


def check_dependencies(columns, jc, items, plan):
    ids = [r["name"] for r in items]
    deleted = plan["delete_ids"]
    for table, cols in sorted(columns.items()):
        if table.startswith(("bak_", "tmp_")) or "_bak_" in table or "_snapshot_" in table:
            continue
        if table in EXCLUDE and not (
            cols - {"job_card_no", "source_job_card_no", "job_card_item_id", "source_item_id"}
        ):
            continue

        conditions, args = [], []
        for col in sorted(cols):
            if col in ("job_card_no", "source_job_card_no"):
                vals = [jc]
            elif col in ("job_card_item_id", "source_item_id"):
                vals = ids
            else:
                vals = deleted
            if vals:
                conditions.append(
                    identifier(col) + " in (" + ",".join(["%s"] * len(vals)) + ")"
                )
                args.extend(vals)
        if not conditions:
            continue

        query = "select * from " + identifier(table) + " where " + " or ".join(conditions)
        if read(query + " limit 1", tuple(args), for_update=True):
            raise RouteError("Dependent records in " + table + " for " + jc)


def assert_safe_schema():
    """All written tables must exist and be transactional, with no stray triggers."""
    rows = frappe.db.sql(
        "select TABLE_NAME as t, ENGINE as e from information_schema.TABLES "
        "where TABLE_SCHEMA = database() and TABLE_NAME in ("
        + ",".join(["%s"] * len(REQUIRED_TABLES)) + ")",
        REQUIRED_TABLES,
        as_dict=True,
    )
    found = {r["t"] for r in rows if str(r["e"]).lower() == "innodb"}
    missing = set(REQUIRED_TABLES) - found
    if missing:
        raise RouteError(
            "Required transactional schema is missing or changed: " + ", ".join(sorted(missing))
        )

    for r in frappe.db.sql(
        "select TRIGGER_NAME as n, EVENT_OBJECT_TABLE as t from information_schema.TRIGGERS "
        "where TRIGGER_SCHEMA = database()",
        as_dict=True,
    ):
        if r["t"] in REQUIRED_TABLES:
            raise RouteError("Unverified trigger on route-write table: " + r["n"])


# --------------------------------------------------------------------------
# the guarded writer
# --------------------------------------------------------------------------

def load_master_route_names(item_code):
    """Ordered master route process names, or () when the item has no route."""
    rows = read(
        "select s.step_no, s.mes_process from " + ST + " s "
        "where s.parent = %s order by s.step_no, s.name",
        (item_code,),
    )
    return tuple(r["mes_process"] for r in rows)


def update_master_route(item_code, names, *, actor, remark, origin, oee_context=False):
    """Edit the master route and synchronise pending job cards, or refuse."""
    names = validate(tuple(incoming_process_name(n) for n in validate(names)))
    assert_safe_schema()

    if not read("select item_code from " + IT + " where item_code = %s",
                (item_code,), for_update=True):
        raise RouteError("Item not found: " + item_code)

    read("select name from " + ST + " where parent = %s order by step_no, name",
         (item_code,), for_update=True)

    old = load_master_route_names(item_code)

    result = {
        "synced": [], "legacy_deferred": [], "active_preserved": [],
        "completed_preserved": [], "matching": [], "removed": 0, "added": 0,
    }
    if keys(old) == keys(names):
        return result
    if oee_context:
        raise RouteError(
            "OEE active-route editing requires the upcoming active-operation "
            "reconciliation step. No route was changed."
        )

    columns = dependency_columns()
    cards = read(
        "select name, job_card_no, final_status from " + JC +
        " where child_code = %s order by job_card_no",
        (item_code,), for_update=True,
    )

    plans = []
    for card in cards:
        jc = card["job_card_no"]
        if str(card["final_status"] or "").casefold() == "completed":
            result["completed_preserved"].append(jc)
            continue

        items = read(
            "select * from " + JI + " where parent = %s and coalesce(is_deleted,0) = 0 "
            "order by idx, name",
            (card["name"],), for_update=True,
        )
        if not items:
            result["legacy_deferred"].append(jc)
            continue

        item_names = [r["item_name"] for r in items]
        rows = read(
            "select * from " + PD + " where job_card = %s " + PD_ORDER,
            (card["name"],), for_update=True,
        )

        # Allow repeated master routes for new JCs only.
        # Do not migrate existing execution histories.
        if len(set(keys(names))) != len(names):
            desired = desired_for(item_code, names, item_names)
            actual = keys(r["process_name"] for r in rows)
            if actual == keys(desired):
                result["matching"].append(jc)
            else:
                result["legacy_deferred"].append(jc)
            continue

        try:
            plan = plan_suffix(
                desired_for(item_code, old, item_names),
                desired_for(item_code, names, item_names),
                rows, items, card["final_status"],
                preserve_active=origin in ("JC_REVIEW", "PROCESS_MASTER"),
            )
            if plan["status"] == "sync":
                check_dependencies(columns, jc, items, plan)
                plans.append((card["name"], jc, rows, plan))
            else:
                bucket = {
                    "match": "matching",
                    "legacy_mismatch": "legacy_deferred",
                    "active_preserved": "active_preserved",
                    "historical": "completed_preserved",
                }[plan["status"]]
                result[bucket].append(jc)
        except RouteError as exc:
            raise RouteError(
                "JC " + jc + ": " + str(exc) + " No Process Master change saved."
            ) from exc

    # Resolve canonical process names without creating ambiguous ones.
    resolved = []
    for n in names:
        rows = read(
            "select name, process_name from " + PR +
            " where lower(trim(process_name)) = lower(trim(%s))",
            (n,), for_update=True,
        )
        if len(rows) > 1 or (rows and process_key(rows[0]["process_name"]) != process_key(n)):
            raise RouteError("Ambiguous process identity: " + n)
        if rows:
            resolved.append(rows[0]["name"])
        else:
            doc = frappe.get_doc({"doctype": "MES Process", "process_name": n})
            doc.insert(ignore_permissions=True)
            resolved.append(doc.name)

    # Replace the master route steps.
    if frappe.db.exists("MES Item Process Route", item_code):
        route = frappe.get_doc("MES Item Process Route", item_code)
    else:
        route = frappe.get_doc({
            "doctype": "MES Item Process Route",
            "item": item_code,
            "item_description": frappe.db.get_value("MES Item", item_code, "item_description"),
        })
    route.steps = []
    for i, pname in enumerate(resolved, 1):
        route.append("steps", {"step_no": i, "mes_process": pname})
    route.num_steps = len(resolved)
    route.save(ignore_permissions=True)

    if keys(load_master_route_names(item_code)) != keys(names):
        raise RouteError("Master route readback failed.")

    defaults = {
        key(r["process_name"]): int(r["default_days"] or 0)
        for r in read("select process_name, default_days from " + PR)
    }

    for card_name, jc, rows, plan in plans:
        ids = plan["delete_ids"]
        prefix = plan["prefix"]
        old_days = {key(r["process_name"]): int(r["days"] or 0) for r in rows}

        if ids:
            deleted = frappe.db.sql(
                "delete from " + PD + " where job_card = %s and name in ("
                + ",".join(["%s"] * len(ids)) + ") and coalesce(is_completed,0) = 0 "
                "and in_time is null",
                (card_name, *ids),
            )
            remaining = read(
                "select name from " + PD + " where job_card = %s and name in ("
                + ",".join(["%s"] * len(ids)) + ")",
                (card_name, *ids),
            )
            if remaining:
                raise RouteError("Concurrent stage change: " + jc)

        for n in plan["new_suffix"]:
            frappe.get_doc({
                "doctype": "MES Job Card Process Day",
                "job_card": card_name,
                "process_name": n,
                "days": old_days.get(key(n), defaults.get(key(n), 0)),
                "is_completed": 0,
            }).insert(ignore_permissions=True)

        actual = read(
            "select name, process_name, days from " + PD + " where job_card = %s " + PD_ORDER,
            (card_name,),
        )
        expected = tuple(r["process_name"] for r in rows[:prefix]) + plan["new_suffix"]
        if (keys(r["process_name"] for r in actual) != keys(expected)
                or [r["name"] for r in actual[:prefix]] != [r["name"] for r in rows[:prefix]]):
            raise RouteError("Execution route readback failed: " + jc)

        total = sum(int(r["days"] or 0) for r in actual)
        frappe.db.sql(
            "update " + JI + " set total_days = %s where parent = %s "
            "and coalesce(is_deleted,0) = 0",
            (total, card_name),
        )

        result["synced"].append(jc)
        result["removed"] += len(ids)
        result["added"] += len(plan["new_suffix"])

    frappe.get_doc({
        "doctype": "MES Process Master Change Log",
        "item_code": item_code,
        "action_type": "CENTRAL_ROUTE_SYNC_V1",
        "changed_at": frappe.utils.now(),
        "changed_by": actor,
        "change_remark": remark,
        "old_data": json.dumps({"route": list(old)}),
        "new_data": json.dumps({"route": list(names), "origin": origin, "sync": result}),
    }).insert(ignore_permissions=True)

    return result


def sync_message(result):
    return (
        "Process Master saved. Synced %d JC(s); %d historical mismatches deferred; "
        "%d active JCs preserved; %d completed JCs preserved."
        % (
            len(result["synced"]),
            len(result["legacy_deferred"]),
            len(result.get("active_preserved", [])),
            len(result["completed_preserved"]),
        )
    )
