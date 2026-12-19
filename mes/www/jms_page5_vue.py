import frappe

from mes.jms_nav import page_context

no_cache = 1


def get_context(context):
    """Data View: the created job cards."""
    page_context(context, "page5")

    roles = [r for r in frappe.get_roles() if r not in ("All", "Guest")]
    is_admin = frappe.session.user == "Administrator" or "System Manager" in roles

    # PORT: supervisor_process_access is not migrated, so dispatch access
    # follows the admin flag rather than a per-supervisor grant.
    context.dispatch_access = is_admin
    context.can_delete_job_card = is_admin
    return context
