"""Sidebar catalogue and shared page context for the ported JMS shell.

Mirrors sidebar_groups in the Flask base.html. Pages are added to PAGES as
they are ported, so the sidebar never shows a dead link.
"""

import os

import frappe

# The page users land on. Change this as new pages are ported.
HOME_ROUTE = "/mes-app/process-master"

# key -> (label, fa icon, route under /mes-app)
PAGES = {
    "cutting_plan": ("Cutting Plan", "fa-scissors", "/mes-app/cutting-plan"),
    "wo_view": ("Job Card", "fa-id-card-o", "/mes-app/job-card"),
    "page5": ("Data View", "fa-table", "/mes-app/data-view"),
    "page1": ("PPC", "fa-clipboard", "/mes-app/ppc"),
    "page2": ("Process Master", "fa-sitemap", "/mes-app/process-master"),
}

GROUPS = [
    ("Job Cards", "fa-id-card-o", ["wo_view"]),
    ("Reports", "fa-bar-chart", ["page5", "page4"]),
    ("Production Planning", "fa-cogs",
     ["page1", "page2", "cnc_intake", "cutting_plan"]),
    ("Materials & Subcontracting", "fa-cubes",
     ["raw_material_shortage", "subcontracting_planning"]),
    ("Traceability & Dispatch", "fa-truck",
     ["page3", "dispatch_planning", "dispatch_tracker"]),
    ("OEE & Tooling", "fa-line-chart",
     ["oee_entry", "oee_dashboard", "oee_summary", "tool_list"]),
    ("Workforce", "fa-calendar-check-o", ["attendance", "attendance_dashboard"]),
    ("Administration", "fa-cog", ["user_management", "page_rights", "login_activity"]),
]


def sidebar(current_key=None):
    out = []
    for name, icon, keys in GROUPS:
        items = []
        for key in keys:
            if key not in PAGES:
                continue
            label, page_icon, route = PAGES[key]
            items.append({
                "key": key,
                "label": label,
                "icon": page_icon,
                "url": route,
                "active": key == current_key,
            })
        if items:
            out.append({
                "name": name,
                "icon": icon,
                "items": items,
                "expanded": any(i["active"] for i in items),
            })
    return out


def page_label(key):
    return PAGES.get(key, ("NMTG MES",))[0]


def asset_version():
    """Cache buster for the ported CSS and JS: changes when any asset changes."""
    root = frappe.get_app_path("mes", "public", "jms")
    latest = max(
        (os.path.getmtime(os.path.join(folder, name))
         for folder, _dirs, files in os.walk(root) for name in files),
        default=0,
    )
    return str(int(latest))


def page_context(context, current_key=None):
    """Everything jms_base.html needs. Every ported page calls this."""
    if frappe.session.user == "Guest":
        target = frappe.local.request.path if frappe.local.request else "/mes-app"
        frappe.local.flags.redirect_location = "/login?redirect-to=" + target
        raise frappe.Redirect

    roles = [r for r in frappe.get_roles() if r not in ("All", "Guest")]

    context.user = frappe.session.user
    context.full_name = frappe.utils.get_fullname(frappe.session.user)
    context.user_role = roles[0] if roles else "User"
    context.is_plant_head = "Plant Head" in roles
    context.csrf_token = frappe.sessions.get_csrf_token()
    context.sidebar_groups = sidebar(current_key)
    context.current_key = current_key
    context.page_title = page_label(current_key) if current_key else "NMTG MES"
    context.asset_version = asset_version()
    return context
