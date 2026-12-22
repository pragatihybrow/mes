"""Data View: read the created job cards.

Ported from the Flask server, routes/data_view.py:
  data_job_cards                -> job_cards()
  data_job_card_filter_options  -> filter_options()

This is the read slice. Flask's version is 1,481 lines, almost all of it an
optional filter builder. Ported here: the core query, pagination, sorting,
free text search, the WIP / status / active-completed scopes, and the generic
Excel style per column include and exclude filters, which are what the grid
actually sends. Not ported yet: the material and vendor fast paths, the
colour tag filter, the last-updated time-of-day range, supervisor scoping and
the dependency enrichment.

Deliberate deviations, each a decision rather than an oversight:

  1. last_audit is always None. audit_trail is not migrated, so there is no
     change history to show in that column. Flask renders it as
     "who - when - old stage to new stage".

  2. supervisor_options is always empty, and the supervisor filter is inert.
     The users table is not migrated.

  3. Vendor options come from the process day rows actually in use, because
     subcontractor_master is not migrated. Flask reads the master list, so
     a vendor configured but never used will not appear.

  4. item_id is Work Order.custom_mes_item_id, because the grid requires a
     positive integer id. Rows created before that field was populated
     report 0 and cannot be acted on until backfilled.

  5. jc.creation stands in for jc.created_at.
"""

import frappe

from mes.bom_master import BOM_LINKS

from mes.item_master import ITEMS
from mes.job_card_store import ITEMS as JOB_CARD_ITEMS, JOB_CARDS, PROCESS_DAYS

JC = JOB_CARDS
JI = JOB_CARD_ITEMS
PD = PROCESS_DAYS
BL = BOM_LINKS
IT = ITEMS

FROM_SQL = (
    " from " + JC + " jc"
    " join " + JI + " ji on ji.parent = jc.name"
    " left join " + PD + " pd_current"
    "   on pd_current.job_card = jc.name"
    "  and lower(trim(pd_current.process_name)) = lower(trim(ji.wip_status))"
)

# Material falls back to the BOM's raw material descriptions, as Flask does.
MATERIAL_SQL = """coalesce(nullif(ji.material, ''), (
    select group_concat(distinct i2.item_description
           order by i2.item_description separator ' / ')
    from """ + BL + """ bl2
    join """ + IT + """ i2 on i2.item_code = bl2.child_code
    where bl2.parent_code = jc.child_code
      and bl2.make_buy = 'I' and bl2.is_alternate = 0
), '')"""

WIP_STAGE_DAYS_SQL = """case
    when lower(trim(ji.wip_status)) = 'raw material'
     and lower(trim(coalesce(ji.rm_hold_reason, ''))) = 'shortage' then 0
    else coalesce((
        select greatest(0, datediff(curdate(), pd3.in_time))
        from """ + PD + """ pd3
        where pd3.job_card = jc.name
          and lower(trim(pd3.process_name)) = lower(trim(ji.wip_status))
          and pd3.in_time is not null and pd3.out_time is null
        limit 1), ji.wip_stage_days, 0)
end"""

FINAL_STATUS_SQL = """case
    when jc.final_status = 'Completed'
      or lower(trim(ji.wip_status)) = 'store' then 'Completed'
    else jc.final_status end"""

DAYS_OVERDUE_SQL = """case
    when ji.delivery_date is not null and ji.delivery_date < curdate()
     and jc.final_status != 'Completed'
    then datediff(curdate(), ji.delivery_date) else 0 end"""

# Filterable and sortable columns, by the name the grid uses.
COLUMN_EXPR = {
    "job_card_no": "jc.job_card_no",
    "so_no": "jc.so_no",
    "customer_name": "jc.customer_name",
    "work_order_no": "jc.work_order_no",
    "parent_code": "jc.parent_code",
    "child_code": "jc.child_code",
    "assembly_name": "jc.assembly_name",
    "erp_status": "jc.erp_status",
    "item_name": "ji.item_name",
    "size": "ji.size",
    "part": "ji.part",
    "material": MATERIAL_SQL,
    "cut_size": "coalesce(nullif(trim(ji.cutting_size), ''), '')",
    "so_qty": "ji.so_qty",
    "actual_qty": "ji.actual_qty",
    "wip_status": "ji.wip_status",
    "rm_hold_reason": "coalesce(ji.rm_hold_reason, '')",
    "remarks": "ji.remarks",
    "vendor_name": "coalesce(pd_current.vendor_name, '')",
    "wip_stage_days": WIP_STAGE_DAYS_SQL,
    "total_days": "coalesce(ji.total_days, 0)",
    "remaining_days": "datediff(ji.delivery_date, curdate())",
    "days_overdue": DAYS_OVERDUE_SQL,
    "final_status": FINAL_STATUS_SQL,
    "delivery_date": "cast(ji.delivery_date as char)",
    "so_date": "cast(jc.so_date as char)",
    "job_card_date": "cast(jc.job_card_date as char)",
    "is_priority": "case when coalesce(ji.is_priority, 0) = 1 then 'Yes' else 'No' end",
}

SEARCH_COLUMNS = ("job_card_no", "so_no", "customer_name", "work_order_no",
                  "parent_code", "child_code", "item_name", "assembly_name")


def _roles():
    return [r for r in frappe.get_roles() if r not in ("All", "Guest")]


def _is_admin():
    return (frappe.session.user == "Administrator"
            or "System Manager" in _roles())


def _build_where(kwargs):
    """Returns (where_sql, params). Unknown filter keys are ignored."""
    clauses = ["1 = 1"]
    params = []

    # PAGE5_COMPLETED_JC_SCOPE_V2: WHERE-only scope, no extra join.
    jc_view = (kwargs.get("jc_view") or "active").strip().lower()
    if jc_view not in ("active", "completed"):
        jc_view = "active"
    if jc_view == "active":
        clauses.append("not (" + FINAL_STATUS_SQL + " = 'Completed')")
    else:
        clauses.append("(" + FINAL_STATUS_SQL + " = 'Completed')")

    search = (kwargs.get("search") or "").strip()
    if search:
        ors = [COLUMN_EXPR[c] + " like %s" for c in SEARCH_COLUMNS]
        clauses.append("(" + " or ".join(ors) + ")")
        params.extend(["%" + search + "%"] * len(SEARCH_COLUMNS))

    wip = (kwargs.get("wip") or "").strip()
    if wip:
        clauses.append("ji.wip_status = %s")
        params.append(wip)

    status = (kwargs.get("status") or "").strip()
    if status:
        clauses.append("(" + FINAL_STATUS_SQL + ") = %s")
        params.append(status)

    for key, expr in (("date_from", "jc.job_card_date >= %s"),
                      ("date_to", "jc.job_card_date <= %s"),
                      ("delivery_from", "ji.delivery_date >= %s"),
                      ("delivery_to", "ji.delivery_date <= %s")):
        value = (kwargs.get(key) or "").strip()
        if value:
            clauses.append(expr)
            params.append(value)

    # Excel style per column filters: xf_<column> includes, xfn_<column> excludes.
    # A value may repeat, so accept a comma separated list too.
    for key, raw in kwargs.items():
        if not (key.startswith("xf_") or key.startswith("xfn_")):
            continue
        exclude = key.startswith("xfn_")
        column = key[4:] if exclude else key[3:]
        expr = COLUMN_EXPR.get(column)
        if not expr:
            continue
        values = raw if isinstance(raw, list) else str(raw).split(",")
        values = [v.strip() for v in values]
        if not values:
            continue
        holes = ", ".join(["%s"] * len(values))
        clauses.append("coalesce(cast((" + expr + ") as char), '') "
                       + ("not in (" if exclude else "in (") + holes + ")")
        params.extend(values)

    return " and ".join(clauses), params


def _order_by(kwargs):
    sort_col = (kwargs.get("sort_col") or "").strip()
    direction = "desc" if (kwargs.get("sort_dir") or "").lower() == "desc" else "asc"
    if sort_col in COLUMN_EXPR:
        return "(" + COLUMN_EXPR[sort_col] + ") " + direction + ", jc.job_card_no"
    # Default keeps urgent rows first, as Flask does.
    return "coalesce(ji.is_priority, 0) desc, jc.job_card_no desc"


def job_cards(**kwargs):
    """GET /api/data/job_cards"""
    try:
        page = max(1, int(kwargs.get("page") or 1))
    except (TypeError, ValueError):
        page = 1
    try:
        per_page = min(500, max(1, int(kwargs.get("per_page") or 50)))
    except (TypeError, ValueError):
        per_page = 50
    offset = (page - 1) * per_page

    where_sql, params = _build_where(kwargs)

    total = frappe.db.sql(
        "select count(*)" + FROM_SQL + " where " + where_sql, params)[0][0]

    rows = frappe.db.sql(
        "select coalesce(ji.legacy_id, 0) as item_id,"
        " jc.job_card_no, jc.so_no, jc.customer_name, jc.work_order_no,"
        " coalesce(ji.is_priority, 0) as is_priority,"
        " jc.parent_code, jc.child_code, jc.assembly_name,"
        " jc.so_date, jc.job_card_date,"
        " (" + FINAL_STATUS_SQL + ") as final_status,"
        " jc.erp_status, ji.item_name, ji.size, ji.part,"
        " (" + MATERIAL_SQL + ") as material,"
        " coalesce(nullif(trim(ji.cutting_size), ''), '') as cut_size,"
        " ji.so_qty, ji.actual_qty, ji.wip_status,"
        " coalesce(ji.rm_hold_reason, '') as rm_hold_reason,"
        " ji.total_days,"
        " datediff(ji.delivery_date, curdate()) as remaining_days,"
        " coalesce(pd_current.is_subcontract, 0) as is_subcontract,"
        " coalesce(pd_current.vendor_name, '') as vendor_name,"
        " (" + WIP_STAGE_DAYS_SQL + ") as wip_stage_days,"
        " ji.delivery_date, ji.remarks, jc.creation as created_at,"
        " (" + DAYS_OVERDUE_SQL + ") as days_overdue,"
        " null as last_audit"          # PORT: audit_trail is not migrated
        + FROM_SQL
        + " where " + where_sql
        + " order by " + _order_by(kwargs)
        + " limit %s offset %s",
        params + [per_page, offset], as_dict=True)

    wip_options = [r[0] for r in frappe.db.sql(
        "select distinct wip_status from " + JI
        + " where wip_status is not null and trim(wip_status) <> ''"
          " order by wip_status")]

    status_options = [r[0] for r in frappe.db.sql(
        "select distinct final_status from " + JC
        + " where final_status is not null order by final_status")]

    wo_options = [r[0] for r in frappe.db.sql(
        "select distinct work_order_no from " + JC
        + " where work_order_no is not null and trim(work_order_no) <> ''"
          " order by work_order_no")]

    return {
        "success": True,
        "data": rows,
        "total": total,
        "page": page,
        "per_page": per_page,
        "wip_options": wip_options,
        "status_options": status_options,
        "wo_options": wo_options,
        "supervisor_options": [],   # PORT: users table is not migrated
        "can_see_priority_column": True,
        "can_see_rm_status": _is_admin(),
    }


def filter_options(**kwargs):
    """GET /api/data/job_cards/filter_options?column=<name>"""
    column = (kwargs.get("column") or "").strip()
    expr = COLUMN_EXPR.get(column)

    if not expr:
        frappe.local.response["http_status_code"] = 400
        return {"success": False,
                "error": "Unknown or unsupported column: " + (column or "(blank)")}

    if column == "vendor_name":
        # PORT: subcontractor_master is not migrated, so the options are the
        # vendors actually present on process day rows.
        values = [r[0] for r in frappe.db.sql(
            "select distinct vendor_name from " + PD
            + " where vendor_name is not null and trim(vendor_name) <> ''"
              " order by vendor_name")]
        if "" not in values:
            values.append("")
        return {"success": True, "column": column, "values": values}

    where_sql, params = _build_where(
        {k: v for k, v in kwargs.items()
         if k not in ("column", "xf_" + column, "xfn_" + column)})

    values = [r[0] for r in frappe.db.sql(
        "select distinct coalesce(cast((" + expr + ") as char), '') as value"
        + FROM_SQL + " where " + where_sql + " order by value", params)]

    return {"success": True, "column": column, "values": values}