"""MES job cards are stored on ERPNext Work Order and Work Order Operation.

These views expose them under the old MES column names, so the screens keep working.
    vw_mes_job_card              one row per Work Order
    vw_mes_job_card_item         one row per Work Order (same name)
    vw_mes_job_card_process_day  fixed stages plus Work Order operations
"""

import frappe

JOB_CARDS = "`vw_mes_job_card`"
ITEMS = "`vw_mes_job_card_item`"
PROCESS_DAYS = "`vw_mes_job_card_process_day`"

# (fieldname key, process name, sort position). These are not BOM operations.
STAGES = (
    ("drawing", "Drawing", 0),
    ("raw_material", "Raw Material", 1),
    ("quality_check", "Quality Check", 10000),
    ("store", "Store", 10001),
)

# Per operation / per stage values, stored as custom_mes_<key>
OPERATION_KEYS = (
    "days", "is_completed", "lead_date", "end_date", "in_time", "out_time",
    "actual_days", "is_subcontract", "vendor_name", "subcontract_lead_days",
    "subcontract_start_date", "subcontract_expected_date",
)
STAGE_KEYS = ("days", "is_completed", "lead_date", "end_date", "in_time",
              "out_time", "actual_days")

LIVE = "wo.docstatus < 2 and coalesce(wo.custom_mes_job_card_no, '') <> ''"


def _stage_select(key, process_name, position):
    columns = []
    for column in OPERATION_KEYS:
        if column in STAGE_KEYS:
            columns.append("wo.custom_mes_{0}_{1} as {1}".format(key, column))
        else:
            columns.append("null as " + column)
    return (
        "select concat(wo.name, '::{key}') as name, wo.name as job_card,"
        " '{process}' as process_name, {position} as seq, {columns}"
        " from `tabWork Order` wo"
        " where {live} and wo.custom_mes_{key}_required = 1"
    ).format(key=key, process=process_name, position=position,
             columns=", ".join(columns), live=LIVE)


def create_views():
    frappe.db.sql_ddl(
        "create or replace view " + JOB_CARDS + " as"
        " select wo.name, wo.creation,"
        " wo.custom_mes_job_card_no as job_card_no,"
        " wo.production_item as child_code,"
        " wo.custom_mes_parent_code as parent_code,"
        " wo.custom_mes_assembly_name as assembly_name,"
        " wo.custom_mes_so_no as so_no,"
        " wo.custom_mes_work_order_no as work_order_no,"
        " wo.custom_mes_customer_name as customer_name,"
        " wo.custom_mes_so_date as so_date,"
        " wo.custom_mes_job_card_date as job_card_date,"
        " case when wo.status = 'Completed' then 'Completed'"
        "      else coalesce(nullif(wo.custom_mes_final_status, ''), 'Pending')"
        " end as final_status,"
        " wo.custom_mes_erp_status as erp_status"
        " from `tabWork Order` wo where " + LIVE)

    same = ("item_name", "material", "size", "part", "dia", "length",
            "cutting_size", "so_qty", "rejected_qty", "hold_qty", "revoked_qty",
            "merged_qty", "rework_qty", "advance_stock", "wip_status",
            "wip_stage_days", "total_days", "is_priority", "is_auto_oee",
            "rejection_reason", "rm_hold_reason", "hold_reason", "remarks")
    frappe.db.sql_ddl(
        "create or replace view " + ITEMS + " as"
        " select wo.name, wo.name as parent, 1 as idx,"
        " wo.custom_mes_item_id as legacy_id,"
        " wo.qty as job_card_qty, wo.produced_qty as actual_qty,"
        " date(wo.expected_delivery_date) as delivery_date,"
        " 0 as is_deleted, "
        + ", ".join("wo.custom_mes_{0} as {0}".format(c) for c in same)
        + " from `tabWork Order` wo where " + LIVE)

    selects = [_stage_select(*stage) for stage in STAGES]
    selects.append(
        "select op.name, wo.name as job_card, op.operation as process_name,"
        " 100 + op.idx as seq, "
        + ", ".join("op.custom_mes_{0} as {0}".format(c) for c in OPERATION_KEYS)
        + " from `tabWork Order` wo"
        " join `tabWork Order Operation` op"
        "   on op.parent = wo.name and op.parenttype = 'Work Order'"
        " where " + LIVE + " and lower(trim(op.operation)) not in"
        " ('drawing', 'raw material', 'quality check', 'store', 'assembly')")
    frappe.db.sql_ddl(
        "create or replace view " + PROCESS_DAYS + " as "
        + " union all ".join(selects))
