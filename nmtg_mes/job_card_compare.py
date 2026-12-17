"""Flask vs Frappe comparison for the job card timeline rules (job_card_rules.py).

Run: bench --site frontend execute nmtg_mes.job_card_compare.run --kwargs "{'out': '/path/results.json'}"

Reference: /tmp/flaskref/jc_pure.py, a verbatim line-range extract of Flask
routes/job_cards.py. Same input to both; outputs (or exception type + message)
compared verbatim. Reads Frappe only; writes nothing; no MySQL access.
"""
import importlib.util
import json
import random

import frappe

from nmtg_mes import job_card_rules as P

REF_PATH = "/tmp/flaskref/jc_pure.py"

# Flask name -> port name
PAIRS = {
	"normalize_text": "normalize_text",
	"normalize_key": "normalize_key",
	"_sequence_process_key": "sequence_process_key",
	"_is_ignored_raw_value": "is_ignored_raw_value",
	"_canonical_process_name": "canonical_process_name",
	"_dedupe_processes": "dedupe_processes",
	"build_final_process_sequence": "build_final_process_sequence",
}
CONSTANTS = ["PROCESS_COUNT", "FIXED_PROCESS_FLOW", "FINAL_PROCESS_PREFIX", "FINAL_PROCESS_SUFFIX", "KNOWN_PROCESS_NAMES"]

EDGE_VALUES = [
	None, float("nan"), 12.0, 12, 0, -1, True, False, 3.5, b"Forging",
	"", " ", "\t\n", " ", " Forging ", " Grinding ", "-", " - ", "--", "none", "None",
	"NaN", "nat", "NaT", "12.0", "12.00", "١٢.0", "3.5", "12/05/2024", "1-1-24", "page 3", "Page-12",
	"page:4", ":", "::", "Item Desc:", "Process Description", "NMTG Mechtrans Pvt Ltd", "Job Card No",
	"X" * 101, "Forging" * 15, "Førging", "FØRGING", "Ø 20 Turning", "Ã¸ 20 Turning",
	"Ã˜ 20", "Fräsen", "Café", "Straße", "İ", "ﬁnish", "Restore", "Store Room",
	"rm", "RM", "rawmat", "Raw  Material", "Raw-Material", "QC", "quality", "Quality-Check", "Quality Check",
	"cutting", "CUTTING", "Drawing", "drawing ", "Assembly", "VMC Machining", "vmc", "CNC Machining",
	"cnc machining 2st side", "Cutting & Turning out side", "Sub-Contract", "Heat-Treatment", "IDGrinding",
	"o.d. grinding", "Turning & Milling", "Inspection Report", "Store", "STORE", "Grinding-ID",
]


def _ref():
	spec = importlib.util.spec_from_file_location("flask_jc_pure", REF_PATH)
	mod = importlib.util.module_from_spec(spec)
	spec.loader.exec_module(mod)
	return mod


def _call(fn, *a, **kw):
	try:
		return ("ok", fn(*a, **kw))
	except Exception as e:  # compare failures too: same type and message
		return ("err", type(e).__name__, str(e))


def _same(a, b):
	# NaN never equals itself; outputs here are strings/lists/bools, so plain == is enough,
	# but guard by comparing reprs when == fails.
	return a == b or repr(a) == repr(b)


class Tally:
	def __init__(self):
		self.n = {}
		self.diff = {}
		self.ndiff = {}
		self.examples = {}

	def check(self, fn, inp, exp, act, example=False):
		self.n[fn] = self.n.get(fn, 0) + 1
		if not _same(exp, act):
			self.ndiff[fn] = self.ndiff.get(fn, 0) + 1
			self.diff.setdefault(fn, [])
			if len(self.diff[fn]) < 25:
				self.diff[fn].append({"input": repr(inp)[:200], "flask": repr(exp)[:300], "frappe": repr(act)[:300]})
		elif example:
			ex = self.examples.setdefault(fn, [])
			if len(ex) < 8:
				ex.append({"input": repr(inp)[:120], "output": repr(exp)[:200]})


def run(out=None):
	F = _ref()
	t = Tally()

	# ---- Frappe inputs ------------------------------------------------------------
	process_names = frappe.get_all("MES Process", pluck="name")
	steps = frappe.db.sql(
		"SELECT parent, mes_process FROM `tabMES Item Process Route Step` "
		"WHERE parenttype='MES Item Process Route' ORDER BY parent, step_no, idx", as_dict=True)
	routes = {}
	for s in steps:
		routes.setdefault(s.parent, []).append(s.mes_process)
	jc_rows = frappe.get_all("MES Job Card Process Day", fields=["job_card", "process_name"],
		order_by="job_card asc, legacy_id asc", limit_page_length=0)
	jc_lists = {}
	for r in jc_rows:
		jc_lists.setdefault(r.job_card, []).append(r.process_name)

	# ---- constants ------------------------------------------------------------------
	for c in CONSTANTS:
		t.check("constants", c, getattr(F, c), getattr(P, c), example=True)

	# ---- single-value functions -----------------------------------------------------
	variants = []
	for n in process_names + list(F.KNOWN_PROCESS_NAMES):
		variants += [n.upper(), n.lower(), "  " + n + "  ", n.replace(" ", " "), n.replace(" ", "-"),
			n.replace("o", "ø"), n.replace("o", "Ã¸"), n + ":", n + " 2", "Process: " + n]
	singles = (
		[("MES Process", v) for v in process_names]
		+ [("route step", s.mes_process) for s in steps]
		+ [("job card stage", r.process_name) for r in jc_rows]
		+ [("variant", v) for v in variants]
		+ [("edge", v) for v in EDGE_VALUES]
	)
	single_fns = ["normalize_text", "normalize_key", "_sequence_process_key", "_is_ignored_raw_value"]
	for src, v in singles:
		for fn in single_fns:
			t.check(fn, v, _call(getattr(F, fn), v), _call(getattr(P, PAIRS[fn]), v), example=src == "edge")
		for ac in (True, False):
			t.check("_canonical_process_name", (v, ac), _call(F._canonical_process_name, v, allow_contains=ac),
				_call(P.canonical_process_name, v, allow_contains=ac), example=src == "edge")

	# ---- list functions -------------------------------------------------------------
	lists = [("route " + k, v) for k, v in routes.items()]
	lists += [("job card " + k, v) for k, v in jc_lists.items()]
	lists += [("route with system stages " + k, ["rm", "Drawing"] + v + ["QC", "Store", "Cutting"])
		for k, v in list(routes.items())[:3000]]
	lists += [("route twice " + k, v + v) for k, v in list(routes.items())[:3000]]
	syn = ["Step %02d" % i for i in range(1, 41)]
	lists += [
		("empty list", []), ("None", None), ("a string, iterated by character", "Forging"),
		("tuple", tuple(process_names[:10])), ("30 x Forging", ["Forging"] * 30),
		("30 distinct", syn[:30]), ("40 distinct", syn), ("exactly 20 distinct", syn[:20]),
		("21 distinct", syn[:21]), ("all 65 processes", process_names),
		("all known names", list(F.KNOWN_PROCESS_NAMES)), ("blanks", [None, "", " ", "-", "none", float("nan")]),
		("only prefix/suffix", ["rm", "QC", "quality", "Store", "Cutting", "Drawing", "Raw Material", "Quality Check"]),
		("case/accents dupes", ["Forging", "forging", "FORGING", "Førging", "Forging "]),
		("101 chars", ["X" * 101, "Forging"]), ("numbers", ["12", "12.0", 12, 12.0, "3.5"]),
		("edge values", [v for v in EDGE_VALUES]), ("mixed with NaN", ["Forging", float("nan"), "Slitting"]),
		("list with non-iterable", None),
	]
	rng = random.Random(20261217)
	pool = process_names + list(F.KNOWN_PROCESS_NAMES) + [v for v in EDGE_VALUES] + syn
	for i in range(5000):
		lists.append(("random %d" % i, [rng.choice(pool) for _ in range(rng.randint(0, 45))]))

	for label, v in lists:
		ex = not label.startswith(("route", "random", "job card"))
		t.check("_dedupe_processes", label, _call(F._dedupe_processes, v), _call(P.dedupe_processes, v), example=ex)
		t.check("build_final_process_sequence", label, _call(F.build_final_process_sequence, v),
			_call(P.build_final_process_sequence, v), example=ex or label.startswith("job card"))

	frappe.db.rollback()  # nothing was written; belt and braces
	total = sum(t.n.values())
	diffs = sum(t.ndiff.values())
	result = {
		"inputs": {"process_names": len(process_names), "route_steps": len(steps), "routes": len(routes),
			"job_cards": len(jc_lists), "job_card_stages": len(jc_rows), "variants": len(variants),
			"edge_values": len(EDGE_VALUES), "lists": len(lists)},
		"checks": t.n, "differ_counts": t.ndiff, "total": total, "differences": {k: v for k, v in t.diff.items()},
		"difference_count": diffs, "examples": t.examples,
	}
	for fn, n in t.n.items():
		print("%-30s checks=%-8d differ=%d" % (fn, n, t.ndiff.get(fn, 0)))
	print("total checks:", total, " differences:", diffs)
	if out:
		with open(out, "w", encoding="utf-8") as f:
			json.dump(result, f, indent=1, ensure_ascii=False, default=repr)
		print("results:", out)
