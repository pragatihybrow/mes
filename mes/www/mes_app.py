import frappe

from mes.jms_nav import HOME_ROUTE

no_cache = 1


def get_context(context):
    """/mes-app is not a page of its own; send users to the first real page."""
    frappe.local.flags.redirect_location = HOME_ROUTE
    raise frappe.Redirect
