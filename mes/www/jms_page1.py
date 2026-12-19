import frappe

from mes.jms_nav import page_context

no_cache = 1


def get_context(context):
    """PPC: job card entry and PDF upload. Ported from Flask page1."""
    page_context(context, "page1")
    return context
