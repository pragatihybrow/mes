import frappe

from mes.jms_nav import page_context

no_cache = 1


def get_context(context):
    """Cutting plan: pick job cards, give them to a batch, print, track."""
    page_context(context, "cutting_plan")
    return context
