"""Sidebar catalogue for the ported JMS shell.

Mirrors sidebar_groups in the Flask base.html. Pages are added here as they
are ported. Only ported pages appear, so there are no dead links.
"""

import frappe

# key, label, fa icon, route under /mes-app
PAGES = {
    "page2": ("Process Master", "fa-sitemap", "/mes-app/process-master"),
}

GROUPS = [
    ("Reports", "fa-bar-chart", ["page5", "page4"]),
    ("Production Planning", "fa-cogs", ["page1", "page2", "cnc_intake", "cutting_plan"]),
    ("Materials & Subcontracting", "fa-cubes", ["raw_material_shortage", "subcontracting_planning"]),
    ("Traceability & Dispatch", "fa-truck", ["page3", "dispatch_planning", "dispatch_tracker"]),
    ("OEE & Tooling", "fa-line-chart", ["oee_entry", "oee_dashboard", "oee_summary", "tool_list"]),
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
            items.append(
                {
                    "key": key,
                    "label": label,
                    "icon": page_icon,
                    "url": route,
                    "active": key == current_key,
                }
            )
        if items:
            out.append(
                {
                    "name": name,
                    "icon": icon,
                    "items": items,
                    "expanded": any(i["active"] for i in items),
                }
            )
    return out


def page_label(key):
    return PAGES.get(key, ("NMTG MES",))[0]
