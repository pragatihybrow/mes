"""Process Master scenarios TC-02, TC-04 .. TC-16: Frappe vs Flask's recorded answers.

Run: bench --site frontend execute nmtg_mes.scenario_tests.run

No MySQL access. Each scenario runs inside its own savepoint, which is rolled back.
Frappe path per scenario, mirroring Flask's edit API (update_master_route):
  1. resolve_route_processes(names, create=True)  validate, rename, validate, lookup/create
  2. write the resolved names into the route (rows updated in place) and doc.save(),
     which runs the MES Item Process Route controller; for a missing item, insert a new route.
Writes /tmp/mes_reports/test_results.json, keyed by test id.
"""
import json

import frappe

from nmtg_mes.nmtg_mes.doctype.mes_item_process_route import mes_item_process_route as C

OUT = "/tmp/mes_reports/test_results.json"
ITEM = "NAINR0000535"
MISSING_ITEM = "NOSUCHITEM0001"
DOCTYPE = "MES Item Process Route"
BASELINE = [
	"CNC Machining 1st Side", "CNC Machining 2nd Side", "Slitting",
	"CNC Machining 1st Side", "CNC Machining 2nd Side", "Slitting",
]


def _step3(name):
	r = list(BASELINE)
	r[2] = name
	return r


# Flask's recorded answers (real run against the Flask test copy).
# reject: expected message; else stored = name at the replaced step, new = new process or None.
SCENARIOS = [
	("TC-02", ITEM, [], dict(http=409, reject="A nonempty Process Master route is required.")),
	("TC-04", ITEM, _step3(""), dict(http=409, reject="Invalid process name (blank or longer than 100 characters).")),
	("TC-05", ITEM, _step3("A" * 101), dict(http=409, reject="Invalid process name (blank or longer than 100 characters).")),
	("TC-06", MISSING_ITEM, list(BASELINE), dict(http=404, reject="Item not found")),
	("TC-07", ITEM, list(BASELINE), dict(http=200, changed=False, new=None)),
	("TC-08", ITEM, _step3("CNC Turning")[:5] + ["CNC-Turning"], dict(http=409, reject="Invalid or ambiguous process name.")),
	("TC-09", ITEM, _step3("---"), dict(http=409, reject="Invalid or ambiguous process name.")),
	("TC-10", ITEM, _step3("  Slitting  "), dict(http=200, changed=False, stored="Slitting", new=None)),
	("TC-11", ITEM, _step3("cnc machining"), dict(http=200, changed=True, stored="Finish Operation", new=None)),
	("TC-12", ITEM, _step3("CNC Machining 2st Side"), dict(http=200, changed=True, stored="CNC Machining 2nd Side", new=None)),
	("TC-13", ITEM, _step3("RM"), dict(http=200, changed=True, stored="RM", new="RM")),
	("TC-14", ITEM, _step3("FORGING"), dict(http=200, changed=True, stored="Forging", new=None)),
	("TC-15", ITEM, _step3("Laser Marking"), dict(http=200, changed=True, stored="Laser Marking", new="Laser Marking")),
	("TC-16", ITEM, _step3("Førging"), dict(http=409, reject="Ambiguous process identity: Førging")),
	# Saved twice in a row, both unchanged; Flask wrote one audit row per save.
	("TC-17", ITEM, list(BASELINE), dict(http=200, changed=False, new=None, saves=2, audit_per_save=1)),
]


def _audit_rows(item):
	"""Frappe's audit trail for a route: Version records (track_changes is on for the doctype)."""
	return frappe.db.count("Version", {"ref_doctype": DOCTYPE, "docname": item})


def _route_state(code):
	if not frappe.db.exists(DOCTYPE, code):
		return None
	d = frappe.get_doc(DOCTYPE, code)
	return [(s.name, s.idx, s.step_no, s.mes_process, s.legacy_id) for s in d.steps], str(d.modified)


def _run_frappe(item, names):
	"""Returns dict(accepted, message, exc, stored_route, changed, new_processes)."""
	before = set(frappe.get_all("MES Process", pluck="name"))
	try:
		_names, procs = C.resolve_route_processes(names, create=True)
		if frappe.db.exists(DOCTYPE, item):
			doc = frappe.get_doc(DOCTYPE, item)
			old = [s.mes_process for s in doc.steps]
			for i, p in enumerate(procs, 1):  # update rows in place so row ids / legacy_id survive
				if i <= len(doc.steps):
					doc.steps[i - 1].step_no, doc.steps[i - 1].mes_process = i, p
				else:
					doc.append("steps", {"step_no": i, "mes_process": p})
			del doc.steps[len(procs):]
			doc.save()
		else:
			old = None
			doc = frappe.get_doc({
				"doctype": DOCTYPE, "item": item,
				"steps": [{"step_no": i, "mes_process": p} for i, p in enumerate(procs, 1)],
			}).insert()
		stored = [s.mes_process for s in frappe.get_doc(DOCTYPE, item).steps]
		created = sorted(set(frappe.get_all("MES Process", pluck="name")) - before)
		return dict(accepted=True, stored=stored, changed=stored != old, new=created)
	except (ValueError, frappe.ValidationError) as e:
		frappe.local.message_log = []
		created = sorted(set(frappe.get_all("MES Process", pluck="name")) - before)
		return dict(accepted=False, message=str(e), exc=type(e).__name__, new=created)


def _combine(runs):
	"""Fold repeated saves into one result: accepted only if all were, changed if any changed."""
	failed = next((r for r in runs if not r["accepted"]), None)
	if failed:
		return failed
	return dict(accepted=True, stored=runs[-1]["stored"], changed=any(r["changed"] for r in runs),
		new=sorted({n for r in runs for n in r["new"]}), audit_each=[r["audit"] for r in runs])


def _describe_flask(exp):
	if "reject" in exp:
		return "%d, rejected: %s" % (exp["http"], exp["reject"])
	parts = ["%d, accepted" % exp["http"]]
	if not exp["changed"]:
		parts.append("route not changed")
	elif exp.get("stored"):
		parts.append("stored as %s" % exp["stored"])
	parts.append("new process %s created" % exp["new"] if exp["new"] else "no new process")
	if exp.get("saves"):
		parts[0] = "%d, accepted both %d saves" % (exp["http"], exp["saves"])
		parts.append("%d audit row per save" % exp["audit_per_save"])
	return ", ".join(parts)


def _describe_frappe(act, stored_name):
	if not act["accepted"]:
		return "Rejected (%s): %s" % (act["exc"], act["message"])
	parts = ["Accepted"]
	if not act["changed"]:
		parts.append("route not changed")
	else:
		parts.append("stored as %s" % stored_name)
	parts.append("new process %s created" % ", ".join(act["new"]) if act["new"] else "no new process")
	if "audit_each" in act:
		parts[0] = "Accepted all %d saves" % len(act["audit_each"])
		parts.append("audit rows per save: %s" % ", ".join(map(str, act["audit_each"])))
	return ", ".join(parts)


def _compare(tid, exp, act, step_index):
	"""Returns (status, note)."""
	if "reject" in exp:
		if act["accepted"]:
			return "no", "Flask rejects this; Frappe accepted it."
		if act["new"]:
			return "no", "Rejected, but Frappe created process(es) first: %s" % act["new"]
		if act["message"] == exp["reject"]:
			return "ok", None
		if isinstance(act.get("exc"), str) and act["exc"] == "LinkValidationError":
			return "ok", ("Same outcome, different wording: Frappe's own link check rejects the unknown item "
				"before the route rules run. Flask answers 404, Frappe raises a validation error.")
		return "no", "Both reject, but with different messages."
	if not act["accepted"]:
		return "no", "Flask accepts this; Frappe rejected it."
	stored_name = act["stored"][step_index] if len(act["stored"]) > step_index else None
	problems = []
	if act["changed"] != exp["changed"]:
		problems.append("route changed=%s, Flask changed=%s" % (act["changed"], exp["changed"]))
	if exp.get("stored") and stored_name != exp["stored"]:
		problems.append("stored %r, Flask %r" % (stored_name, exp["stored"]))
	if (act["new"] or None) != ([exp["new"]] if exp["new"] else None):
		problems.append("new processes %s, Flask %s" % (act["new"], exp["new"]))
	if "audit_per_save" in exp and act.get("audit_each") != [exp["audit_per_save"]] * exp["saves"]:
		problems.append("audit rows per save %s, Flask %s each" % (act.get("audit_each"), exp["audit_per_save"]))
	return ("no", "Differs from Flask: " + "; ".join(problems) + ".") if problems else ("ok", None)


NOTES = {
	"TC-11": "In Frappe the rename happens in the edit-path helper (resolve_route_processes), as in Flask's edit API. "
		"Saving a route document directly does not rename (open question Q2).",
	"TC-12": "As TC-11: the rename is applied by the edit-path helper, not by a direct document save.",
	"TC-13": "Matches Flask, including Flask's behaviour of creating RM beside Raw Material (open question Q1).",
	"TC-08": "CNC Turning placed at step 3 and CNC-Turning at step 6.",
	"TC-17": "Flask writes its audit trail from two places: routes/process_master.py "
		"(_central_pm_update_item) writes an UPDATE_ITEM row with the user's remark on every save, and "
		"process_route_sync.py writes CENTRAL_ROUTE_SYNC_V1 only when the route changed. So an unchanged "
		"save leaves one row and a changed save leaves two. Frappe's change history (Version records) is "
		"written only when something changed, so an unchanged save leaves none. Required: the future Frappe "
		"edit endpoint must write an audit record with the user's remark on every save, including saves "
		"that change nothing, to match Flask (PM-66).",
}


def run(out=None):
	out = out or OUT
	if [s[3] for s in _route_state(ITEM)[0]] != BASELINE:
		raise RuntimeError("Baseline route for %s is not the expected six steps; aborting." % ITEM)
	if frappe.db.exists("MES Item", MISSING_ITEM):
		raise RuntimeError(MISSING_ITEM + " exists; pick another missing item code.")
	count_before = frappe.db.count("MES Process")
	route_before = _route_state(ITEM)

	results = {}
	for tid, item, names, exp in SCENARIOS:
		sp = "scenario_" + tid.replace("-", "_")
		frappe.db.savepoint(sp)
		try:
			runs = []
			for _ in range(exp.get("saves", 1)):
				audit_before = _audit_rows(item)
				r = _run_frappe(item, names)
				r["audit"] = _audit_rows(item) - audit_before
				runs.append(r)
		finally:
			frappe.db.rollback(save_point=sp)
		act = runs[-1] if len(runs) == 1 else _combine(runs)
		step_index = 2
		stored_name = act.get("stored", [None] * 3)[step_index] if act["accepted"] else None
		status, note = _compare(tid, exp, act, step_index)
		entry = {"status": status, "flask": _describe_flask(exp), "frappe": _describe_frappe(act, stored_name)}
		note = " ".join(x for x in (note, NOTES.get(tid)) if x)
		if note:
			entry["note"] = note
		results[tid] = entry
		print("%-6s %-3s flask: %s\n              frappe: %s%s" % (
			tid, status, entry["flask"], entry["frappe"], ("\n              note: " + note) if note else ""))

	frappe.db.rollback()
	count_after = frappe.db.count("MES Process")
	route_after = _route_state(ITEM)
	if count_after != count_before or route_after != route_before:
		raise RuntimeError("Safety check failed: MES Process %s -> %s, route unchanged=%s"
			% (count_before, count_after, route_after == route_before))
	print("safety: MES Process %d before, %d after; %s route unchanged (rows, legacy ids, modified)"
		% (count_before, count_after, ITEM))

	with open(out, "w", encoding="utf-8") as f:
		json.dump(results, f, indent=1, ensure_ascii=False)
	print("%d of %d scenarios agree" % (sum(r["status"] == "ok" for r in results.values()), len(results)))
	print(out)
