import frappe
from mes.jms_nav import sidebar, page_label

no_cache = 1


def get_context(context):
    if frappe.session.user == "Guest":
        frappe.local.flags.redirect_location = "/login?redirect-to=/mes-app"
        raise frappe.Redirect

    path = frappe.local.request.path if frappe.local.request else "/mes-app"
    current = "page2" if "process-master" in path else None

    context.user = frappe.session.user
    context.full_name = frappe.utils.get_fullname(frappe.session.user)
    roles = [r for r in frappe.get_roles() if r not in ("All", "Guest")]
    context.user_role = roles[0] if roles else "User"
    context.csrf_token = frappe.sessions.get_csrf_token()
    context.sidebar_groups = sidebar(current)
    context.page_title = page_label(current) if current else "NMTG MES"
    context.current_key = current
    return context
