import frappe

from mes.jms_nav import page_context

no_cache = 1


def get_context(context):
    """The Vue pilot of Process Master, read only."""
    page_context(context, "page2")
    return context
