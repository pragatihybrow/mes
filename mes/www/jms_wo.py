import frappe

from mes.jms_nav import page_context

no_cache = 1


def get_context(context):
    """One job card: an ERPNext Work Order with its process rows."""
    page_context(context, "wo_view")
    return context
