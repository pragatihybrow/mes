import frappe

from mes.jms_nav import page_context

no_cache = 1


def get_context(context):
    """Job card upload review. The token is read from the URL by jc_review.js."""
    page_context(context, "page1")
    return context
