"""Flask vs Frappe comparison for JC-27, the PDF upload job card timeline.

Run: bench --site frontend execute nmtg_mes.job_card_pdf_compare.run --kwargs "{'out': '/path/results.json'}"

Reference: /tmp/flaskref/jc_pdf.py, a verbatim line-range extract of Flask routes/job_cards.py
(made by /tmp/flaskref/extract_jc_pdf.py). Flask's real code runs against an in-memory
FakeCursor: no database is touched. The stage rows Flask would INSERT are compared with
build_pdf_timeline(). Reads Frappe only; writes nothing; no MySQL access.
"""
import importlib.util
import json
import random
import sys
import types

import frappe

from nmtg_mes import job_card_rules as P

REF_PATH = "/tmp/flaskref/jc_pdf.py"
JC = "TEST-JC"


def _ref():
	spec = importlib.util.spec_from_file_location("flask_jc_pdf", REF_PATH)
	mod = importlib.util.module_from_spec(spec)
	spec.loader.exec_module(mod)
	return mod


class FakeCursor:
	"""Answers exactly the SQL the JC-27 path issues; anything else is an error.

	Timeline columns are reported as existing, so Flask's ALTER TABLE branch never runs.
	The job card is new: no existing stage rows, no process_default_days.
	"""

	def __init__(self, F, item_names=(), process_master_rows=(), process_names=()):
		self.F = F
		self.item_names = list(item_names)
		self.pm_rows = list(process_master_rows)
		self.process_names = list(process_names)
		self.inserted = []
		self._rows = []

	def execute(self, sql, args=None):
		q = " ".join(sql.split())
		if "information_schema.COLUMNS" in q:
			self._rows = [{"COUNT(*)": 1}]
		elif q.startswith("SELECT item_name FROM job_card_items"):
			rows = [{"item_name": n} for n in self.item_names]
			self._rows = rows[:1] if "LIMIT 1" in q else rows
		elif q.startswith("SELECT id, process_name, COALESCE(is_completed, 0) AS is_completed FROM job_card_process_days"):
			self._rows = []
		elif q.startswith("DELETE FROM job_card_process_days WHERE job_card_no"):
			self._rows = []
		elif q.startswith("SELECT process_name, default_days FROM process_default_days"):
			self._rows = []
		elif q.startswith("INSERT INTO job_card_process_days"):
			self.inserted.append(args[1])
			self._rows = []
		elif "FROM process_master" in q:
			self._rows = [dict(zip(self.F.PROCESS_COLUMNS, r)) for r in self.pm_rows]
		elif q.startswith("SELECT process_name FROM processes"):
			self._rows = [{"process_name": n} for n in self.process_names]
		else:
			raise AssertionError("FakeCursor: unexpected SQL: " + q[:120])

	def fetchone(self):
		return self._rows[0] if self._rows else None

	def fetchall(self):
		return list(self._rows)


def _install_quality_check_stub():
	"""_initial_process_can_start_now imports routes.quality_check at run time. It only
	decides whether the first stage's clock starts (in_time), never the route."""
	saved = {k: sys.modules.get(k) for k in ("routes", "routes.quality_check")}
	pkg = types.ModuleType("routes")
	qc = types.ModuleType("routes.quality_check")
	qc._get_pending_c_child_gate_rows = lambda cursor, jc, item: []
	qc._child_c_gate_override_exists = lambda cursor, jc, item: False
	pkg.quality_check = qc
	sys.modules["routes"], sys.modules["routes.quality_check"] = pkg, qc
	return saved


def _restore(saved):
	for k, v in saved.items():
		if v is None:
			sys.modules.pop(k, None)
		else:
			sys.modules[k] = v


def _call(fn, *a, **kw):
	try:
		return ("ok", fn(*a, **kw))
	except Exception as e:
		return ("err", type(e).__name__, str(e))


def flask_timeline(F, pdf, item_names, refs):
	cur = FakeCursor(F, item_names)
	r = _call(F.jc27_pdf_block, cur, JC, pdf, refs, None)
	return ("ok", cur.inserted) if r[0] == "ok" else r


def frappe_timeline(pdf, item_names, refs):
	child_c = P.is_child_c_item(item_names[0] if item_names else "")
	return _call(P.build_pdf_timeline, pdf, child_c=child_c, reference_names=refs)


class Tally:
	def __init__(self):
		self.n, self.ndiff, self.diff, self.examples = {}, {}, {}, {}

	def check(self, group, inp, exp, act, example=False):
		self.n[group] = self.n.get(group, 0) + 1
		if exp != act:
			self.ndiff[group] = self.ndiff.get(group, 0) + 1
			d = self.diff.setdefault(group, [])
			if len(d) < 25:
				d.append({"input": repr(inp)[:300], "flask": repr(exp)[:400], "frappe": repr(act)[:400]})
		elif example:
			ex = self.examples.setdefault(group, [])
			if len(ex) < 12:
				ex.append({"input": repr(inp)[:300], "output": repr(exp)[:400]})


JUNK = ["M/c. No", "M/C. NO.", "Mch No", "Machine No 4", "Shift", "Operator", "Date", "Checked By",
	"Issue Qty", "OK Qty", "O.K. Qty", "Rej Qty", "R/W Qty", "Hrs", "Remarks", "Sign", "Signature", "No",
	"Process", "Process Description", "Sub Contractor", "Chn No", "Special Tool", "Inspection Status",
	"0", "000", "12", "3.5", "-", "_", ":", "::", "", " ", None, "nan", "none"]
NAMES_EDGE = ["CNC Machining 1st Side - 2", "VMC(3)", "Drilling: 4 holes", "Forging123", "Turningx",
	"CNC", "cnc machining", "Coller cutting", "CNC Machining 2st Side", "CNC Machining 3rd Side",
	"Førging", "Fräsen", "X" * 101, "Assembly", "ASSEMBLY", "Sub Assembly", "Cutting", "cutting ",
	"Store", "STORE", "Store Room", "QC", "Quality Check", "quality", "RM", "Raw Material", "Drawing",
	"drawing", "Finish Operation", "Heat Treatment (HT)", "Heat-Treatment", "Slitting", "Slitting/2",
	"Inspection", "Straße Turning"]
ITEMS = [["Part A"], ["Part A-C"], ["PART A - C"], ["part a-c"], ["Part A-C "], ["Part A-CC"], ["Part A C"],
	["Part A-C", "Other"], ["Other", "Part A-C"], [], [""], [None]]


def run(out=None):
	F = _ref()
	saved = _install_quality_check_stub()
	try:
		result = _run(F)
	finally:
		_restore(saved)
	frappe.db.rollback()  # nothing was written; belt and braces
	for g, n in result["checks"].items():
		print("%-34s checks=%-7d differ=%d" % (g, n, result["differ_counts"].get(g, 0)))
	print("total checks:", result["total"], " differences:", result["difference_count"])
	if out:
		with open(out, "w", encoding="utf-8") as f:
			json.dump(result, f, indent=1, ensure_ascii=False, default=repr)
		print("results:", out)


def _run(F):
	t = Tally()

	# ---- Frappe inputs ------------------------------------------------------------
	procs = [p.name for p in frappe.get_all("MES Process", fields=["name", "legacy_id"], order_by="legacy_id asc")]
	steps = frappe.db.sql(
		"SELECT parent, mes_process FROM `tabMES Item Process Route Step` "
		"WHERE parenttype='MES Item Process Route' ORDER BY parent, step_no, idx", as_dict=True)
	routes = {}
	for s in steps:
		routes.setdefault(s.parent, []).append(s.mes_process)
	jc_stages = {}
	for r in frappe.get_all("MES Job Card Process Day", fields=["job_card", "process_name"],
			order_by="job_card asc, legacy_id asc", limit_page_length=0):
		jc_stages.setdefault(r.job_card, []).append(r.process_name)
	jc_items = {}
	for r in frappe.get_all("MES Job Card Item", fields=["parent", "item_name", "is_deleted", "legacy_id"],
			filters={"parenttype": "MES Job Card"}, order_by="parent asc, legacy_id asc", limit_page_length=0):
		if not r.is_deleted:
			jc_items.setdefault(r.parent, []).append(r.item_name)

	# ---- reference names: Flask loader (fake cursor) vs port ------------------------
	# process_master is not in Frappe; the realistic set uses processes only.
	real_refs = F._load_pdf_process_reference_names(FakeCursor(F, process_names=procs))
	t.check("reference names", "process_master=[], processes=65 MES Process", ("ok", real_refs),
		_call(P.pdf_reference_names, (), procs), example=True)
	route_list = list(routes.values())
	pm_rows = [(r + [None] * 25)[:25] for r in route_list[:3000]]
	syn_refs = F._load_pdf_process_reference_names(FakeCursor(F, process_master_rows=pm_rows, process_names=procs))
	flat_pm = [v for row in pm_rows for v in row]
	t.check("reference names", "process_master=3,000 routes as p1..p25 rows, processes=65", ("ok", syn_refs),
		_call(P.pdf_reference_names, flat_pm, procs), example=True)
	rng = random.Random(27)
	for i in range(200):
		rows = [[rng.choice(procs + NAMES_EDGE + JUNK) for _ in range(25)] for _ in range(rng.randint(0, 6))]
		names = [rng.choice(procs + NAMES_EDGE) for _ in range(rng.randint(0, 10))]
		exp = F._load_pdf_process_reference_names(FakeCursor(F, process_master_rows=rows, process_names=names))
		t.check("reference names", "random %d" % i, ("ok", exp),
			_call(P.pdf_reference_names, [v for row in rows for v in row], names))
	ref_sets = {"real": real_refs, "with process_master": syn_refs}

	# ---- canonicalize_pdf_process_candidate, single values -------------------------
	values = procs + [s.mes_process for s in steps] + NAMES_EDGE + JUNK
	values += [n + suffix for n in procs for suffix in (" 2", "-2", ":x", "(3)", "x", "/a", " - op 10")]
	for label, refs in ref_sets.items():
		for v in values:
			t.check("canonicalize_pdf_process_candidate", (label, v),
				_call(F._canonicalize_pdf_process_candidate, v, refs),
				_call(P.canonicalize_pdf_process_candidate, v, refs), example=v in NAMES_EDGE[:12])

	# ---- JC-27 timelines ---------------------------------------------------------------
	def both(group, label, pdf, items, refs=real_refs, example=False):
		t.check(group, {"case": label, "pdf": pdf, "items": items},
			flask_timeline(F, pdf, items, refs), frappe_timeline(pdf, items, refs), example=example)

	for jc, stages in jc_stages.items():
		real_items = jc_items.get(jc, [])
		for items in (real_items, ["Part A"], ["Part A-C"]):
			both("JC-27 job card stage lists", jc, stages, items, example=True)
	for code, names in routes.items():
		for items in (["Part A"], ["Part A-C"]):
			both("JC-27 routes as PDF lists", code, names, items)
	for code, names in list(routes.items())[:2000]:
		for label, pdf in (("+Assembly", names + ["Assembly"]), ("Cutting first", ["Cutting"] + names),
				("+QC end", names + ["Quality Check"]), ("Drawing/RM first", ["Drawing", "RM"] + names),
				("Store mid", names[:1] + ["Store"] + names[1:]), ("junk mixed", [JUNK[0]] + names + ["OK Qty"])):
			for items in (["Part A"], ["Part A-C"]):
				both("JC-27 routes with additions", code + " " + label, pdf, items)
		both("JC-27 with process_master refs", code, names, ["Part A"], refs=syn_refs)

	edge_lists = [
		("empty", []), ("None", None), ("a string", "Forging"), ("tuple", ("Forging", "Slitting")),
		("blanks only", ["", " ", None, "-", "nan"]), ("junk only", JUNK),
		("junk mixed", ["Forging", "M/c. No", "Slitting", "OK Qty", "12", "Remarks"]),
		("repeats", ["Slitting", "CNC Machining 1st Side", "Slitting", "Slitting"]),
		("Assembly start/mid/end", ["Assembly", "Forging", "Assembly", "Slitting", "ASSEMBLY"]),
		("Cutting present", ["Cutting", "Forging", "Slitting"]), ("Cutting absent", ["Forging", "Slitting"]),
		("Cutting twice", ["Cutting", "Forging", "Cutting"]),
		("system stages in PDF", ["Drawing", "Raw Material", "Cutting", "Forging", "Quality Check", "Store"]),
		("QC/Store mid", ["Forging", "Store", "QC", "Slitting"]), ("RM alias", ["RM", "rawmat", "Forging"]),
		("names with suffixes", ["CNC Machining 1st Side - 2", "VMC(3)", "Drilling: 4 holes", "Forging123"]),
		("unknown names", ["Laser Marking", "Fräsen", "Førging", "X" * 101]),
		("renames", ["cnc machining", "CNC Machining 2st Side", "Coller cutting"]),
		("30 steps", ["Step %02d" % i for i in range(30)]), ("all 65 processes", procs),
		("all edge names", NAMES_EDGE), ("mixed NaN", ["Forging", float("nan"), "Slitting"]),
	]
	for label, pdf in edge_lists:
		for items in ITEMS:
			for rlabel, refs in ref_sets.items():
				both("JC-27 edge cases", "%s / %s" % (label, rlabel), pdf, items, refs=refs, example=rlabel == "real" and items in (["Part A"], ["Part A-C"]))

	pool = procs + NAMES_EDGE + JUNK
	for i in range(5000):
		pdf = [rng.choice(pool) for _ in range(rng.randint(0, 30))]
		both("JC-27 random", "random %d" % i, pdf, rng.choice(ITEMS), refs=rng.choice([real_refs, syn_refs]))

	total = sum(t.n.values())
	return {
		"inputs": {"process_names": len(procs), "route_steps": len(steps), "routes": len(routes),
			"job_cards": len(jc_stages), "job_card_stage_rows": sum(map(len, jc_stages.values())),
			"real_reference_names": len(real_refs), "synthetic_reference_names": len(syn_refs)},
		"checks": t.n, "differ_counts": t.ndiff, "total": total,
		"difference_count": sum(t.ndiff.values()), "differences": t.diff, "examples": t.examples,
	}
