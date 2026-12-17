"""Flask vs Frappe comparison for Process Master rules PM-01 .. PM-17.

Run: bench --site frontend execute nmtg_mes.process_master_compare.run --kwargs "{'out': '/path/results.json'}"

Same input goes to the Flask original (/tmp/flaskref/services/process_route_service.py
and process_route_sync.py, imported directly) and to the Frappe port; outputs are
compared verbatim. MySQL is read with SELECT only. Every Frappe write made here is
rolled back. Flask update_master_route is never called (it writes to MySQL); it is
replaced by a stub that raises.
"""
import json
import sys
from collections import Counter, defaultdict

import frappe

from nmtg_mes import route_rules as R
from nmtg_mes.nmtg_mes.doctype.mes_item_process_route import mes_item_process_route as C

FLASK_ROOT = "/tmp/flaskref"
SYNC_PATH = FLASK_ROOT + "/services/process_route_sync.py"
DOCTYPE = "MES Item Process Route"

# PM-16/PM-17 live inline in Flask update_master_route, which must never run. The
# oracle in _flask_pm16 is a copy of these lines; the harness refuses to run if the
# Flask source no longer contains them verbatim.
PM16_SOURCE_LINES = (
	"rows=read(cursor,'SELECT id,process_name FROM processes WHERE LOWER(TRIM(process_name))=LOWER(TRIM(%s)) FOR UPDATE',(n,))",
	"if len(rows)>1 or (rows and process_key(rows[0]['process_name'])!=process_key(n)):",
	"raise RouteError('Ambiguous process identity: '+n)",
	"if rows: pids.append(rows[0]['id'])",
	"cursor.execute('INSERT INTO processes (process_name) VALUES (%s)',(n,)); pids.append(cursor.lastrowid)",
	"names = validate(tuple(incoming_process_name(n) for n in validate(names)))",
)


def _flask():
	pre = sys.modules.get("services")
	if pre is not None and not str(getattr(pre, "__file__", "")).startswith(FLASK_ROOT):
		raise RuntimeError("another 'services' package is already imported: %s" % pre)
	sys.path.insert(0, FLASK_ROOT)
	try:
		import services.process_route_service as F
		import services.process_route_sync as S
	finally:
		sys.path.remove(FLASK_ROOT)
	assert F.__file__.startswith(FLASK_ROOT) and S.__file__.startswith(FLASK_ROOT)

	def _blocked(*a, **kw):
		raise RuntimeError("Flask update_master_route writes to MySQL and must never be called")

	S.update_master_route = _blocked
	with open(SYNC_PATH, encoding="utf-8") as f:
		src = f.read()
	missing = [line for line in PM16_SOURCE_LINES if line not in src]
	if missing:
		raise RuntimeError("Flask source changed; PM-16 oracle is stale: %s" % missing)
	return F, S


def _flask_pm16(cur, S, n):
	"""Oracle: process_route_sync.py update_master_route lines 223-228 for one name.
	FOR UPDATE removed (read-only SELECT). Where Flask would INSERT (PM-17) this
	returns ('insert', n) instead of executing anything."""
	cur.execute("SELECT id,process_name FROM processes WHERE LOWER(TRIM(process_name))=LOWER(TRIM(%s))", (n,))
	rows = cur.fetchall()
	if len(rows) > 1 or (rows and S.process_key(rows[0]["process_name"]) != S.process_key(n)):
		return ("err", "Ambiguous process identity: " + n)
	if rows:
		return ("id", rows[0]["id"])
	return ("insert", n)


def _frappe_pm16(n, legacy):
	r = _call(C.resolve_process, n)
	if r[0] == "err":
		return r
	return ("insert", n) if r[1] is None else ("id", legacy[r[1]])


class FakeCursor:
	"""Serves Flask's SELECTs from in-memory data so both sides get identical input.

	items: set of item codes. steps: {code: [(step_no, process_id, name, row_id)]}.
	job_cards: {job_card_no: child_code}. Emulates ORDER BY step_no, id and LEFT JOIN.
	"""

	def __init__(self, items, steps, job_cards=None):
		self.items, self.steps, self.job_cards = items, steps, job_cards or {}
		self._rows = []

	def execute(self, sql, args):
		(arg,) = args
		if "FROM items" in sql:
			self._rows = [{"item_code": arg}] if arg in self.items else []
		elif "FROM item_processes" in sql:
			rows = sorted(self.steps.get(arg, []), key=lambda r: (r[0], r[3]))
			self._rows = [
				{"step_no": a, "process_id": b, "process_name": c, "item_process_id": d}
				for a, b, c, d in rows
			]
		elif "FROM job_cards" in sql:
			self._rows = [{"child_code": self.job_cards[arg]}] if arg in self.job_cards else []
		else:
			raise AssertionError("unexpected SQL: " + sql)

	def fetchone(self):
		return self._rows[0] if self._rows else None

	def fetchall(self):
		return list(self._rows)


def _call(fn, *a, **kw):
	try:
		return ("ok", fn(*a, **kw))
	except (ValueError, frappe.ValidationError) as e:  # RouteError is a ValueError
		return ("err", str(e))


class Rule:
	def __init__(self, rid, title):
		self.rid, self.title = rid, title
		self.n = self.passed = 0
		self.failures = []
		self.examples = []

	def check(self, inp, expected, actual, example=False):
		self.n += 1
		ok = expected == actual
		self.passed += ok
		rec = {"input": inp, "expected": expected, "actual": actual, "pass": ok}
		if not ok and len(self.failures) < 20:
			self.failures.append(rec)
		if example and len(self.examples) < 6:
			self.examples.append(rec)

	def as_dict(self):
		return {
			"rule": self.rid, "title": self.title, "checks": self.n, "passed": self.passed,
			"failed": self.n - self.passed, "examples": self.examples, "failures": self.failures,
		}


def _short(v):
	s = repr(v)
	return s if len(s) <= 160 else s[:157] + "..."


def _frappe_doc_outcome(item, steps):
	"""Run the real controller on an in-memory document (no DB write)."""
	doc = frappe.get_doc({
		"doctype": DOCTYPE, "item": item,
		"steps": [{"step_no": a, "mes_process": c, "legacy_id": d} for a, _b, c, d in steps],
	})
	try:
		doc.validate()
	except frappe.ValidationError as e:
		frappe.local.message_log = []
		return ("err", str(e))
	try:
		return ("ok", doc.get_master_steps())
	except R.RouteError as e:
		return ("err", str(e))


def _flask_route_outcome(F, items, steps, code):
	r = _call(F.load_master_route, FakeCursor(items, steps), code)
	if r[0] == "ok":
		return ("ok", tuple((s.step_no, s.process_name) for s in r[1].steps))
	return r


def run(out=None):
	F, S = _flask()
	rules = {}

	def rule(rid, title):
		return rules.setdefault(rid, Rule(rid, title))

	# ---- load target data once -------------------------------------------------
	items = set(frappe.get_all("MES Item", pluck="name"))
	proc_id = {p.name: p.legacy_id for p in frappe.get_all("MES Process", fields=["name", "legacy_id"])}
	steps = defaultdict(list)
	for s in frappe.db.sql(
		"SELECT parent, step_no, mes_process, legacy_id, idx FROM `tabMES Item Process Route Step` "
		"WHERE parenttype=%s ORDER BY parent, idx", DOCTYPE, as_dict=True):
		steps[s.parent].append((s.step_no, proc_id.get(s.mes_process) or 0, s.mes_process, s.legacy_id or s.idx))
	route_codes = sorted(frappe.get_all(DOCTYPE, pluck="name"))

	# ---- PM-01 .. PM-06: controller vs Flask load_master_route, base + mutations
	mut_rule = {
		"base": ("PM-06", "Repeats allowed and preserved"),
		"missing_item": ("PM-01", "Item must exist"),
		"step_zero": ("PM-02", "step_no > 0"),
		"step_negative": ("PM-02", "step_no > 0"),
		"step_duplicate": ("PM-03", "step_no unique"),
		"name_blank": ("PM-04", "Name non-blank, <= 100 chars"),
		"name_spaces": ("PM-04", "Name non-blank, <= 100 chars"),
		"name_101": ("PM-04", "Name non-blank, <= 100 chars"),
		"name_100": ("PM-04", "Name non-blank, <= 100 chars"),
		"name_padded": ("PM-04", "Name non-blank, <= 100 chars"),
		"empty_route": ("PM-05", "Empty route rejected, no default"),
	}

	def mutate(kind, code, st):
		st = list(st)
		if kind == "missing_item":
			return "__NO_SUCH_ITEM__" + code, st
		if kind == "empty_route":
			return code, []
		a, b, c, d = st[0]
		if kind == "step_zero":
			st[0] = (0, b, c, d)
		elif kind == "step_negative":
			st[0] = (-1, b, c, d)
		elif kind == "step_duplicate":
			if len(st) < 2:
				return None
			st[1] = (a, st[1][1], st[1][2], st[1][3])
		elif kind == "name_blank":
			st[0] = (a, b, "", d)
		elif kind == "name_spaces":
			st[0] = (a, b, "   \t ", d)
		elif kind == "name_101":
			st[0] = (a, b, "X" * 101, d)
		elif kind == "name_100":
			st[0] = (a, b, "X" * 100, d)
		elif kind == "name_padded":
			st[0] = (a, b, "  " + "Y" * 100 + "  ", d)
		return code, st

	repeat_routes = 0
	for i, code in enumerate(route_codes, 1):
		for kind, (rid, title) in mut_rule.items():
			m = mutate(kind, code, steps[code])
			if m is None:
				continue
			mcode, mst = m
			fitems = items if kind != "missing_item" else items - {mcode}
			expected = _flask_route_outcome(F, fitems, {mcode: mst}, mcode)
			actual = _frappe_doc_outcome(mcode, mst)
			rule(rid, title).check(
				{"route": code, "mutation": kind}, _short(expected), _short(actual), example=(i <= 2))
			if kind == "base" and expected[0] == "ok":
				names = [n for _p, n in expected[1]]
				repeat_routes += len(set(map(R.process_key, names))) != len(names)
		if i % 2000 == 0:
			frappe.local.message_log = []
			print("... PM-01..06", i, "of", len(route_codes))

	# PM-01/PM-05 also through the module-level load_master_route (DB path), all routes
	r = rule("PM-01", "Item must exist")
	for code in route_codes + ["", "   ", "__NO_SUCH_ITEM__"]:
		expected = _flask_route_outcome(F, items, steps, code)
		got = _call(C.load_master_route, code)
		actual = ("ok", got[1][1]) if got[0] == "ok" else got
		r.check({"load_master_route": code}, _short(expected), _short(actual), example=code in ("", "__NO_SUCH_ITEM__"))
	# An item that exists but has no route: PM-05
	no_route = sorted(items - set(route_codes))[:500]
	r5 = rule("PM-05", "Empty route rejected, no default")
	for code in no_route:
		expected = _flask_route_outcome(F, items, steps, code)
		got = _call(C.load_master_route, code)
		actual = ("ok", got[1][1]) if got[0] == "ok" else got
		r5.check({"load_master_route (item without route)": code}, _short(expected), _short(actual), example=True)

	# ---- PM-07 route_position --------------------------------------------------
	r7 = rule("PM-07", "route_position, explicit occurrence for repeats")
	for code in route_codes:
		route = tuple(n for _a, _b, n, _d in sorted(steps[code], key=lambda s: (s[0], s[3])))
		cnt = Counter(map(R.process_key, route))
		probes = []
		for n in dict.fromkeys(route):
			k = cnt[R.process_key(n)]
			probes += [(n, None), (n, 0), (n, k + 1), (n, True), (n, "1"), (n, 1.0)]
			probes += [(n, o) for o in range(1, k + 1)]
			probes += [("  " + n.upper() + " ", None), (" ".join(n.split()).lower(), 1)]
		probes += [("__not_in_route__", None), ("__not_in_route__", 1), ("", None), (None, None)]
		for name, occ in probes:
			expected = _call(F.route_position, route, name, occurrence=occ)
			actual = _call(R.route_position, route, name, occurrence=occ)
			r7.check({"route": code, "name": name, "occurrence": repr(occ)},
				_short(expected), _short(actual), example=len(r7.examples) < 6 and cnt[R.process_key(name)] > 1)
	# also on execution routes (system stages included), using Flask's builder
	for code in route_codes[:2000]:
		st = [F.MasterStep(a, b or 0, n, d) for a, b, n, d in sorted(steps[code], key=lambda s: (s[0], s[3]))]
		route = F.build_execution_route(F.MasterRoute(code, tuple(st)))
		for n in set(route) | {"rm", "QC", "Store"}:
			for occ in (None, 1, 2):
				r7.check({"exec_route": code, "name": n, "occurrence": occ},
					_short(_call(F.route_position, route, n, occurrence=occ)),
					_short(_call(R.route_position, route, n, occurrence=occ)))

	# ---- PM-08 load_job_card_master -------------------------------------------
	r8 = rule("PM-08", "Master resolved via job_cards.child_code")
	jcs = {j.name: j.child_code for j in frappe.get_all("MES Job Card", fields=["name", "child_code"])}
	for jc in list(jcs) + ["", "  ", "__NO_SUCH_JC__"]:
		e = _call(F.load_job_card_master, FakeCursor(items, steps, jcs), jc)
		expected = ("ok", tuple((s.step_no, s.process_name) for s in e[1].steps)) if e[0] == "ok" else e
		got = _call(C.load_job_card_master, jc)
		actual = ("ok", got[1][1]) if got[0] == "ok" else got
		r8.check({"job_card_no": jc}, _short(expected), _short(actual), example=True)

	# ---- PM-11, PM-12, PM-14 normalisation ------------------------------------
	all_names = sorted({n for st in steps.values() for _a, _b, n, _d in st} | set(proc_id))
	edge = ["", None, 0, 12, "  ", "\t\n", "RM", " rm ", "Raw  Material", "rawmat", "RAWMATERIAL",
		"raw-material", "QC", "q c", "QualityCheck", "quality", "Quality  Check", "Straße", "ǅ", "İstanbul",
		"CNC Machining", "cnc   machining", "Finish operation", "CNC MACHINING 2ST SIDE",
		"cnc machining 2nd side", "  Drilling  ", "Ø Turning", " Grinding ", "ΣΊΣΥΦΟΣ", "ﬁnish"]
	r11 = rule("PM-11", "process_key whitespace + casefold")
	r12 = rule("PM-12", "process_key alias map")
	r14 = rule("PM-14", "incoming_process_name canonical rename")
	alias_inputs = {"rm", "rawmat", "rawmaterial", "qc", "qualitycheck", "quality"}
	for v in all_names + edge:
		e, a = _call(F.process_key, v), _call(R.process_key, v)
		target = r12 if " ".join(str(v or "").split()).casefold() in alias_inputs else r11
		target.check({"value": v}, _short(e), _short(a), example=v in edge)
		r14.check({"value": v}, _short(_call(F.incoming_process_name, v)),
			_short(_call(R.incoming_process_name, v)), example=v in edge)
	# per step across all routes
	for code in route_codes:
		for _a, _b, n, _d in steps[code]:
			r11.check({"route": code, "step": n}, F.process_key(n), R.process_key(n))
			r14.check({"route": code, "step": n}, F.incoming_process_name(n), R.incoming_process_name(n))

	# ---- PM-09, PM-10, PM-13: Flask process_route_sync validate() / key() --------
	r9 = rule("PM-09", "validate(): non-empty sequence, names non-blank <= 100")
	r10 = rule("PM-10", "validate(): strict-key identity clash or blank key")
	r13 = rule("PM-13", "key(): strict ledger key")
	r914 = rule("PM-09+14", "edit path: validate, rename, validate (sync l.173)")

	def flask_prepare(names):
		return S.validate(tuple(S.incoming_process_name(n) for n in S.validate(names)))

	def by_message(res):
		return r10 if res[0] == "err" and res[1] == S_AMBIG else r9

	S_AMBIG = "Invalid or ambiguous process name."
	edge_routes = [
		[], (), "Drilling", None, 5, {"Drilling"}, ["Drilling"], ["  "], [""], [None], [5], [b"Drilling"],
		["X" * 100], ["X" * 101], ["  " + "X" * 100 + "  "], ["  " + "X" * 99 + "  ", "X" * 101],
		("Drilling", "Drilling"), ["Drilling", " drilling "], ["CNC-Turning", "CNC Turning"],
		["Ø Turning", "Dia Turning"], ["ø turning", "Dia-Turning"], ["Øturning", "diaturning"], ["---"], ["-", "Drilling"],
		["rm", "Raw Material"], ["RawMaterial", "raw material"], ["Raw-Material", "raw material"],
		["QC", "Quality Check", "quality-check"], ["cnc machining", "Finish Operation"],
		["CNC Machining", "finish-operation"], ["CNC Machining 2st side", "CNC Machining 2nd Side"],
		["Drilling", 7], ["ß", "ss"], ["Straße", "strasse"], ["\u00a0Drilling\u00a0"], ["\u200b"],
	]
	for inp in edge_routes:
		e, a_ = _call(S.validate, inp), _call(R.validate_route_names, inp)
		by_message(e).check({"names": inp}, _short(e), _short(a_), example=True)
		r914.check({"names": inp}, _short(_call(flask_prepare, inp)),
			_short(_call(R.prepare_incoming_route, inp)), example=True)

	def variants(names):
		yield "base", names
		yield "tuple", tuple(names)
		yield "padded", ["  " + n + "\t" for n in names]
		yield "blank_added", names + ["   "]
		yield "101_added", names + ["Z" * 101]
		yield "none_added", names + [None]
		yield "punct_added", names + ["--"]
		spaced = next((n for n in names if " " in n.strip()), None)
		if spaced:
			yield "hyphen_clash", names + [spaced.strip().replace(" ", "-")]

	for i, code in enumerate(route_codes, 1):
		names = [n for _a, _b, n, _d in sorted(steps[code], key=lambda s: (s[0], s[3]))]
		for kind, v in variants(names):
			e, a_ = _call(S.validate, v), _call(R.validate_route_names, v)
			by_message(e).check({"route": code, "variant": kind}, _short(e), _short(a_))
			if kind in ("base", "padded", "hyphen_clash"):
				r914.check({"route": code, "variant": kind}, _short(_call(flask_prepare, v)),
					_short(_call(R.prepare_incoming_route, v)))
		# real controller with a strict-key clash: Flask load_master_route + validate vs doc.validate()
		spaced = next((n for n in names if " " in n), None)
		if spaced:
			mst = steps[code] + [(10_000, 0, spaced.replace(" ", "-"), 10_000_000)]
			fl = _flask_route_outcome(F, items, {code: mst}, code)
			if fl[0] == "ok":
				fl = _call(S.validate, [n for _p, n in fl[1]])
				fl = ("ok", None) if fl[0] == "ok" else fl
			fr = _frappe_doc_outcome(code, mst)
			fr = ("ok", None) if fr[0] == "ok" else fr
			r10.check({"controller": code, "added step": spaced.replace(" ", "-")}, _short(fl), _short(fr),
				example=len(r10.examples) < 6)
		if i % 4000 == 0:
			frappe.local.message_log = []

	all_strings = all_names + [x for x in edge if isinstance(x, str)] + [
		"Ø-Turning  2", "Raw-Material", "QC", "---", "øø", "ØD Grinding", "O.D. Grinding", "Ⅻ", "１２", "²"]
	for v in all_strings + [None, 0, 12]:
		r13.check({"value": v}, _short(_call(S.key, v)), _short(_call(R.strict_key, v)), example=v in ("Ø-Turning  2", "ØD Grinding", "１２", "²", None))

	rejected = []
	for code in route_codes:
		names = [n for _a, _b, n, _d in sorted(steps[code], key=lambda s: (s[0], s[3]))]
		res = _call(S.validate, names)
		if res[0] != "ok":
			rejected.append((code, res[1], names))
	sk_groups = defaultdict(set)
	for p in proc_id:
		sk_groups[S.key(p)].add(S.process_key(p))
	collisions = {k: sorted(v) for k, v in sk_groups.items() if len(v) > 1}

	# ---- PM-16: Flask lookup on MySQL (SELECT only) vs Frappe on MariaDB ----------
	r16 = rule("PM-16", "Process identity lookup (Flask sync l.223-226)")
	legacy = {n: proc_id[n] for n in proc_id}
	probes = _pm16_probes(proc_id)
	flask16 = {}
	from nmtg_mes.migrate_jms import _src
	conn = _src()
	try:
		cur = conn.cursor()
		for p in probes:
			flask16[p] = _flask_pm16(cur, S, p)
		# full edit pipeline (l.173 then l.223-228) per probe
		pipe_flask = {}
		for p in probes:
			try:
				names = flask_prepare([p])
			except ValueError as e:
				pipe_flask[p] = ("err", str(e))
				continue
			res = []
			for n in names:  # Flask raises at the first ambiguous name (l.225)
				r = _flask_pm16(cur, S, n)
				if r[0] == "err":
					res = r
					break
				res.append(r)
			pipe_flask[p] = res if isinstance(res, tuple) else (names, res)
	finally:
		conn.close()
	for p in probes:
		r16.check({"lookup": p}, flask16[p], _frappe_pm16(p, legacy),
			example=p in ("Førging", "FORGING", "Analing", "rm", "Raw  Material", "cnc machining"))
	for p in probes:
		got = _call(C.resolve_route_processes, [p])
		if got[0] == "ok":
			names, _ = got[1]
			got = (names, [_frappe_pm16(n, legacy) for n in names])
		r16.check({"edit pipeline": p}, _short(pipe_flask[p]), _short(got))

	# ---- PM-17: Frappe only, inside a savepoint that is rolled back --------------
	r17 = rule("PM-17", "Create process when no match (Frappe only, rolled back)")
	sp = "pm17_test"
	before = frappe.db.count("MES Process")
	frappe.db.savepoint(sp)
	try:
		route = [sorted(proc_id)[0], "__PM17 New Process__", "cnc machining"]
		want_names = flask_prepare(route)
		conn = _src()
		try:
			cur = conn.cursor()
			want = [_flask_pm16(cur, S, n) for n in want_names]  # SELECT only, no INSERT
		finally:
			conn.close()
		got = _call(C.resolve_route_processes, route, create=True)
		r17.check({"route": route, "step": "names after l.173"}, want_names, got[1][0] if got[0] == "ok" else got, example=True)
		resolved = got[1][1] if got[0] == "ok" else []
		decisions = [("insert" if w[0] == "insert" else "id") for w in want]
		r17.check({"route": route, "step": "Flask decisions (insert/id) vs Frappe"},
			decisions, [("insert" if r and legacy.get(r) is None and r not in legacy else "id") for r in resolved], example=True)
		new = frappe.get_doc("MES Process", "__PM17 New Process__") if frappe.db.exists("MES Process", "__PM17 New Process__") else None
		r17.check({"created record": "__PM17 New Process__"},
			{"process_name": "__PM17 New Process__", "legacy_id": 0, "default_days": 0},
			new and {"process_name": new.process_name, "legacy_id": new.legacy_id or 0, "default_days": new.default_days or 0}, example=True)
		r17.check({"inserts in this transaction": route}, 1, frappe.db.count("MES Process") - before, example=True)
		again = _call(C.resolve_route_processes, ["__pm17 NEW process__"], create=True)
		r17.check({"second save, other casing": "__pm17 NEW process__"}, ("ok", (("__pm17 NEW process__",), ["__PM17 New Process__"])),
			again, example=True)
		r17.check({"ambiguous name never inserts": "Førging"}, ("err", "Ambiguous process identity: Førging"),
			_call(C.resolve_route_processes, ["Førging"], create=True), example=True)
		r17.check({"count after ambiguous": "Førging"}, 1, frappe.db.count("MES Process") - before)
	finally:
		frappe.db.rollback(save_point=sp)
	r17.check({"after rollback": "MES Process count"}, before, frappe.db.count("MES Process"), example=True)

	# ---- Real save path (insert/save hooks), rolled back ------------------------
	save = rule("SAVE", "Controller runs on real save")
	frappe.db.savepoint("save_test")
	try:
		code = next(c for c in route_codes if len(steps[c]) >= 2)
		doc = frappe.get_doc(DOCTYPE, code)
		save.check({"save unchanged": code}, "ok", _call(doc.save)[0], example=True)
		doc = frappe.get_doc(DOCTYPE, code)
		doc.steps[1].step_no = doc.steps[0].step_no
		got = _call(doc.save)
		frappe.local.message_log = []
		save.check({"save duplicate step_no": code}, ("err", "INVALID_MASTER_STEP: %s / %s" % (code, doc.steps[0].step_no)), got, example=True)
		doc = frappe.get_doc(DOCTYPE, code)
		doc.steps[0].step_no = 0
		got = _call(doc.save)
		frappe.local.message_log = []
		save.check({"save step_no 0": code}, ("err", "INVALID_MASTER_STEP: %s / 0" % code), got, example=True)
	finally:
		frappe.db.rollback(save_point="save_test")

	# ---- source parity: Flask on MySQL data vs Frappe port on Frappe data -------
	parity = _source_parity(F, route_codes)

	frappe.db.rollback()
	result = {
		"rules": [r.as_dict() for r in sorted(rules.values(), key=lambda r: r.rid)],
		"routes_tested": len(route_codes), "routes_with_repeats": repeat_routes,
		"pm09_10_rejected_routes": rejected[:50], "pm09_10_rejected_count": len(rejected),
		"strict_key_collisions_among_processes": collisions,
		"source_parity": parity,
	}
	for r in result["rules"]:
		print("%-10s %-58s checks=%-7d passed=%-7d failed=%d" % (r["rule"], r["title"], r["checks"], r["passed"], r["failed"]))
	print("source parity:", {k: v for k, v in parity.items() if k != "diffs"})
	print("pm09/10 rejected routes:", len(rejected), " strict-key collisions:", collisions)
	if out:
		with open(out, "w") as f:
			json.dump(result, f, indent=1, default=str, ensure_ascii=False)
		print("results:", out)


def _pm16_probes(proc_id):
	probes = set()
	for p in proc_id:
		probes |= {p, p.upper(), p.lower(), "  " + p + "  ", "\t" + p, p.replace(" ", "  "),
			p.replace("o", "ö").replace("a", "á"), p.replace("o", "ø"), p.replace(" ", "-")}
	probes |= {"rm", "QC", "raw material", "Quality Check", "store", "cnc machining",
		"CNC MACHINING 2ST SIDE", "Raw  Material", "__no_such_process__", "Strasse", "Æ"}
	return sorted(probes)


def _source_parity(F, route_codes):
	"""Flask load_master_route over source rows (two bulk SELECTs) vs Frappe load_master_route."""
	from nmtg_mes.migrate_jms import _src
	conn = _src()
	try:
		cur = conn.cursor()
		cur.execute("SELECT item_code FROM items")
		items = {r["item_code"] for r in cur.fetchall()}
		cur.execute("SELECT ip.item_code, ip.step_no, ip.process_id, p.process_name, ip.id "
			"FROM item_processes ip LEFT JOIN processes p ON p.id = ip.process_id")
		steps = defaultdict(list)
		for r in cur.fetchall():
			steps[r["item_code"]].append((r["step_no"], r["process_id"], r["process_name"], r["id"]))
	finally:
		conn.close()
	codes = sorted(set(steps) | set(route_codes))
	cur = FakeCursor(items, steps)
	same, diffs, outcomes = 0, [], Counter()
	for code in codes:
		e = _call(F.load_master_route, cur, code)
		expected = ("ok", tuple((s.step_no, s.process_name) for s in e[1].steps)) if e[0] == "ok" else e
		got = _call(C.load_master_route, code)
		actual = ("ok", got[1][1]) if got[0] == "ok" else got
		outcomes[(expected[0], expected[1].split(":")[0] if expected[0] == "err" else "")] += 1
		if expected == actual:
			same += 1
		elif len(diffs) < 40:
			diffs.append({"code": code, "flask_on_mysql": _short(expected), "frappe": _short(actual)})
	return {"source_route_items": len(steps), "source_rows": sum(map(len, steps.values())),
		"codes_compared": len(codes), "same": same, "differ": len(codes) - same,
		"flask_outcomes": {"%s %s" % k: v for k, v in outcomes.items()}, "diffs": diffs}
