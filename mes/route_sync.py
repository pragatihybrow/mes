"""Guarded master route edit.

The route is the item's BOM. Saving it submits a new BOM version and refreshes
draft Work Orders that have not started. Submitted Work Orders keep their route.

Caller owns the transaction, so this module never commits.
"""

import json

import frappe

from mes import bom_master

from mes.bom_master import ROUTE_STEPS, current_bom
from mes.job_card_store import OPERATION_KEYS, STAGES
from mes.work_order import process_rows

from mes.shop_masters import OPERATIONS, create_operation

from mes.item_master import get_item

from mes.route_rules import (
    RouteError,
    incoming_process_name,
    process_key,
    strict_key as key,
)

ST = ROUTE_STEPS
PR = OPERATIONS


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


def read(sql, args=(), for_update=False):
    if for_update:
        sql = sql + " for update"
    return frappe.db.sql(sql, args, as_dict=True)


def assert_safe_schema():
    """The views this writer reads must exist."""
    for view in ("vw_mes_bom_route_step", "vw_mes_job_card_process_day"):
        if not frappe.db.sql("show tables like %s", (view,)):
            raise RouteError("Run bench migrate. Missing view: " + view)


def load_master_route_names(item_code):
    """Ordered master route process names, or () when the item has no route."""
    rows = read(
        "select s.step_no, s.mes_process from " + ST + " s "
        "where s.parent = %s order by s.step_no, s.name",
        (item_code,),
    )
    return tuple(r["mes_process"] for r in rows)


def _started(work_order):
    """True once work has moved past Drawing and Raw Material."""
    qty = frappe.db.get_value("Work Order", work_order, [
        "produced_qty", "custom_mes_rejected_qty", "custom_mes_hold_qty",
        "custom_mes_revoked_qty", "custom_mes_merged_qty", "custom_mes_rework_qty"])
    return any(qty) or any(
        key(row.process_name) not in (key("Drawing"), key("Raw Material"))
        and (row.is_completed or row.in_time or row.out_time)
        for row in process_rows(work_order))


def _refresh(work_order, bom, defaults):
    """Reload a draft Work Order from the new BOM, keeping planning data.

    Returns False, changing nothing, if a removed operation holds planning data.
    """
    doc = frappe.get_doc("Work Order", work_order)
    fields = ["custom_mes_" + k for k in OPERATION_KEYS]
    old = {}
    for op in doc.operations:
        old.setdefault(key(op.operation), []).append({f: op.get(f) for f in fields})

    doc.bom_no = bom
    doc.set("operations", [])
    doc.get_items_and_operations_from_bom()
    for op in doc.operations:
        values = old.get(key(op.operation))
        if values:
            op.update(values.pop(0))
        else:
            op.custom_mes_days = defaults.get(key(op.operation), 0)

    planning = ("custom_mes_vendor_name", "custom_mes_is_subcontract",
                "custom_mes_lead_date", "custom_mes_subcontract_start_date")
    if any(v.get(f) for values in old.values() for v in values for f in planning):
        return False

    doc.custom_mes_total_days = (
        sum(int(op.custom_mes_days or 0) for op in doc.operations)
        + sum(int(doc.get("custom_mes_{0}_days".format(s)) or 0) for s, _p, _n in STAGES))
    doc.save(ignore_permissions=True)
    return True


def update_master_route(item_code, names, *, actor, remark, origin, oee_context=False):
    """Edit the master route and refresh draft job cards, or refuse."""
    names = validate(tuple(incoming_process_name(n) for n in validate(names)))
    assert_safe_schema()

    if not get_item(item_code, for_update=True):
        raise RouteError("Item not found: " + item_code)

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

    # Resolve canonical process names without creating ambiguous ones.
    resolved = []
    for n in names:
        rows = read(
            "select name, name as process_name from `tabOperation`"
            " where lower(trim(name)) = lower(trim(%s))",
            (n,), for_update=True,
        )
        if len(rows) > 1 or (rows and process_key(rows[0]["process_name"]) != process_key(n)):
            raise RouteError("Ambiguous process identity: " + n)
        resolved.append(rows[0]["name"] if rows else create_operation(n).name)

    # The route is the BOM's operations: submit a new BOM version.
    bom_master.set_operations(item_code, resolved)
    if keys(load_master_route_names(item_code)) != keys(names):
        raise RouteError("Master route readback failed.")

    defaults = {
        key(r["process_name"]): int(r["default_days"] or 0)
        for r in read("select process_name, default_days from " + PR)
    }
    bom = current_bom(item_code)
    cards = frappe.get_all(
        "Work Order",
        filters={"production_item": item_code, "docstatus": ("<", 2),
                 "custom_mes_job_card_no": ("is", "set")},
        fields=["name", "docstatus", "status", "custom_mes_job_card_no",
                "custom_mes_final_status"])
    for card in cards:
        jc = card.custom_mes_job_card_no
        if "Completed" in (card.status, card.custom_mes_final_status):
            result["completed_preserved"].append(jc)
        elif card.docstatus == 1 or _started(card.name):
            result["active_preserved"].append(jc)
        elif _refresh(card.name, bom, defaults):
            result["synced"].append(jc)
        else:
            result["legacy_deferred"].append(jc)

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
