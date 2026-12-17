# Copyright (c) 2026, NMTG Mechtrans Techniques Pvt. Ltd and contributors
# For license information, please see license.txt
"""Process Master route structure rules PM-01 .. PM-10, PM-16, PM-17.

Ported from Flask services/process_route_service.py (PM-01 .. PM-08) and
services/process_route_sync.py (PM-09, PM-10 validate(); PM-16, PM-17 from
update_master_route lines 173 and 221-228).
"""

import frappe
from frappe.model.document import Document

from nmtg_mes.route_rules import (
	RouteError,
	check_master_steps,
	prepare_incoming_route,
	process_key,
	validate_route_names,
)

# MySQL jms_demo2.processes.process_name is utf8mb4_0900_ai_ci; MariaDB defaults to
# utf8mb4_unicode_ci, which does not equate e.g. "ø" with "o". Pin the source collation
# so the PM-16 lookup matches exactly what Flask matches.
SOURCE_COLLATION = "utf8mb4_0900_ai_ci"


class MESItemProcessRoute(Document):
	def validate(self):
		try:
			ordered = self.get_master_steps()
			validate_route_names([name for _pos, name in ordered])  # PM-09, PM-10
		except RouteError as e:
			frappe.throw(str(e), title="Invalid process route")
		self.num_steps = len(self.steps)

	def get_master_steps(self):
		"""PM-01 .. PM-06. Returns ((step_no, process_name), ...) in step order."""
		code = resolve_item(self.item)
		return check_master_steps(
			code, [(s.step_no, s.mes_process, s.legacy_id or s.idx) for s in self.steps]
		)


def resolve_item(child_code):
	"""PM-01. Item lookup by code; returns the stored code."""
	code = str(child_code or "").strip()
	if not code:
		raise RouteError("CHILD_CODE_REQUIRED")
	found = frappe.db.get_value("MES Item", {"name": code}, "name")
	if not found:
		raise RouteError("ITEM_NOT_FOUND: " + code)
	return str(found)


def load_master_route(child_code):
	"""PM-01 .. PM-06. Port of Flask load_master_route; never supplies a default route."""
	code = resolve_item(child_code)
	steps = []
	if frappe.db.exists("MES Item Process Route", code):
		steps = frappe.get_all(
			"MES Item Process Route Step",
			filters={"parent": code, "parenttype": "MES Item Process Route"},
			fields=["step_no", "mes_process", "legacy_id", "idx"],
		)
	return code, check_master_steps(code, [(s.step_no, s.mes_process, s.legacy_id or s.idx) for s in steps])


def load_job_card_master(job_card_no):
	"""PM-08. Master is resolved through the job card's child_code, never its stages."""
	jc = str(job_card_no or "").strip()
	if not jc:
		raise RouteError("JOB_CARD_REQUIRED")
	if not frappe.db.exists("MES Job Card", jc):
		raise RouteError("JOB_CARD_NOT_FOUND: " + jc)
	return load_master_route(frappe.db.get_value("MES Job Card", jc, "child_code"))


def resolve_process(name, create=False):
	"""PM-16, PM-17. Port of Flask update_master_route lines 223-228 for one name.

	Flask takes a FOR UPDATE lock; the caller owns the transaction, so lock with
	frappe.db.sql(..., for_update) there if needed. PM-17 runs only when create=True:
	steps are Link fields, so validate() never needs to create a process.
	"""
	rows = frappe.db.sql(
		"SELECT name, process_name FROM `tabMES Process` "
		"WHERE LOWER(TRIM(process_name)) = LOWER(TRIM(%s)) COLLATE " + SOURCE_COLLATION,
		(name,),
		as_dict=True,
	)
	if len(rows) > 1 or (rows and process_key(rows[0].process_name) != process_key(name)):
		raise RouteError("Ambiguous process identity: " + name)
	if rows:
		return rows[0].name
	if not create:
		return None
	# Flask inserts process_name only (no default_days, no legacy id: the row is new).
	return frappe.get_doc({"doctype": "MES Process", "process_name": name}).insert().name


def resolve_route_processes(names, create=False):
	"""PM-09, PM-14, PM-16, PM-17 for an edited route, in Flask's order:
	validate, rename (PM-14), validate, then resolve each name in route order.
	Returns (names, [MES Process name or None]). Does not write route steps and does
	not perform job card sync (PM-28 onward, out of scope)."""
	names = prepare_incoming_route(names)
	return names, [resolve_process(n, create=create) for n in names]
