"""Flask vs Frappe comparison report: one self-contained, offline HTML page.

Run: bench --site frontend execute nmtg_mes.test_report.run
     bench --site frontend execute nmtg_mes.test_report.run --kwargs "{'items': ['NAINR0000535', 'NACLS0000002']}"

Reads MySQL jms_demo2 with SELECT only (via migrate_jms._src) and Frappe read-only.
Writes nothing except the HTML file.
"""
import datetime
import json
import os
from html import escape

import frappe

from nmtg_mes.migrate_jms import _src

OUT = "/tmp/mes_reports/comparison.html"
CASES = "/tmp/mes_rules/test_cases.json"
RESULTS = "/tmp/mes_reports/test_results.json"
DEFAULT_ITEMS = ["NAINR0000535"]

PILLS = {
	"ok": ("match", "Match"),
	"no": ("differ", "Differ"),
	"wait": ("neutral", "Waiting"),
	None: ("neutral", "Not run"),
}

CSS = """
*{box-sizing:border-box}
html{background:#f6f4ef}
body{margin:0 auto;max-width:960px;padding:48px 32px 64px;color:#2b2a27;
 font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
 font-size:17px;line-height:1.5}
header{border-bottom:2px solid #2b2a27;padding-bottom:16px;margin-bottom:40px}
h1{font-size:30px;font-weight:650;margin:0 0 6px;letter-spacing:-.01em}
h2{font-size:21px;font-weight:650;margin:48px 0 16px}
.sub{color:#77736b}
.small{font-size:14px}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e2ded5;border-radius:10px;overflow:hidden}
th,td{padding:12px 16px;text-align:left;border-bottom:1px solid #ece9e2}
tr:last-child td{border-bottom:0}
th{font-size:13px;font-weight:600;color:#77736b;text-transform:uppercase;letter-spacing:.05em;background:#faf9f6}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
.note{margin:10px 2px 0;font-size:14px;color:#77736b}
.card{background:#fff;border:1px solid #e2ded5;border-radius:10px;padding:20px 24px;margin:0 0 16px;break-inside:avoid}
.head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}
.title{font-weight:650}
.pill{flex:none;display:inline-block;padding:3px 12px;border-radius:999px;font-size:14px;font-weight:600;white-space:nowrap}
.pill.match{background:#e2f0e4;color:#1d6531}
.pill.differ{background:#f7e0dc;color:#9f2a1c}
.pill.neutral{background:#ebe9e4;color:#5f5b54}
.pill.explained{background:#faecd2;color:#86560a}
td.why{font-size:15px;color:#5f5b54}
.rule{margin:14px 0 0;padding:8px 14px;background:#f8f7f3;border-left:3px solid #cfcac0;
 border-radius:0 6px 6px 0;font-size:15px;color:#5f5b54}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:18px}
.label{font-size:12px;font-weight:600;color:#8a867d;text-transform:uppercase;letter-spacing:.08em;margin-bottom:6px}
ol{margin:0;padding-left:1.6em}
li{padding:1px 0}
.val{margin:0;white-space:pre-wrap;word-break:break-word}
.dash{color:#a9a59c}
footer{margin-top:32px;padding-top:14px;border-top:1px solid #e2ded5;color:#5f5b54}
@media (max-width:640px){
 body{padding:28px 16px 40px;font-size:16px}
 h1{font-size:24px}
 .cols{grid-template-columns:1fr;gap:14px}
 th,td{padding:10px}
}
@media print{
 html,body{background:#fff}
 body{padding:0;max-width:none}
 .pill{border:1px solid currentColor}
}
"""


def _fmt(n):
	return "{:,}".format(n) if isinstance(n, int) else escape(str(n))


def _pill(status):
	cls, label = PILLS.get(status, PILLS[None])
	return '<span class="pill %s">%s</span>' % (cls, label)


def _count_result(key, counts, target, orphans):
	"""Record-count status: ('ok'|'explained'|'no', why).

	Explained only when BOTH shortfalls are exactly accounted for by the item codes
	that have rows in item_processes but no row in items (computed from MySQL each run).
	"""
	if counts[key] == target[key]:
		return "ok", ""
	codes, steps = orphans["codes"], orphans["steps"]
	explained = (
		codes > 0
		and counts["routes"] - target["routes"] == codes
		and counts["steps"] - target["steps"] == steps
	)
	if explained and key == "routes":
		return "explained", "%s item codes have a route but no item record. Flask rejects the same %s." % (
			_fmt(codes), _fmt(codes))
	if explained and key == "steps":
		return "explained", "These %s steps belong to the %s item codes with no item record." % (
			_fmt(steps), _fmt(codes))
	return "no", ""


def _count_pill(status):
	label = {"ok": ("match", "Match"), "explained": ("explained", "Explained")}.get(status, ("differ", "Differ"))
	return '<span class="pill %s">%s</span>' % label


def _value(v):
	"""A list becomes a numbered list, anything else a paragraph; nothing is a dash."""
	if v is None or v == "" or v == []:
		return '<p class="val dash">&mdash;</p>'
	if isinstance(v, (list, tuple)):
		return "<ol>%s</ol>" % "".join("<li>%s</li>" % escape(str(x)) for x in v)
	if not isinstance(v, str):
		v = json.dumps(v, ensure_ascii=False)
	return '<p class="val">%s</p>' % escape(v)


def _columns(flask_value, frappe_value):
	return (
		'<div class="cols"><div><div class="label">Flask</div>%s</div>'
		'<div><div class="label">Frappe</div>%s</div></div>' % (_value(flask_value), _value(frappe_value))
	)


def _read_source(item_codes):
	"""All MySQL reads, SELECT only."""
	conn = _src()
	try:
		cur = conn.cursor()

		def one(sql, args=()):
			cur.execute(sql, args)
			return list(cur.fetchone().values())[0]

		counts = {
			"processes": one("SELECT COUNT(*) FROM processes"),
			"items": one("SELECT COUNT(*) FROM items"),
			"routes": one("SELECT COUNT(DISTINCT item_code) FROM item_processes"),
			"steps": one("SELECT COUNT(*) FROM item_processes"),
		}
		cur.execute(
			"SELECT COUNT(DISTINCT ip.item_code) AS codes, COUNT(*) AS steps FROM item_processes ip "
			"LEFT JOIN items i ON i.item_code = ip.item_code WHERE i.item_code IS NULL"
		)
		orphans = cur.fetchone()

		routes, descriptions = {}, {}
		for code in item_codes:
			cur.execute(
				"SELECT p.process_name FROM item_processes ip LEFT JOIN processes p ON p.id = ip.process_id "
				"WHERE ip.item_code = %s ORDER BY ip.step_no, ip.id",
				(code,),
			)
			routes[code] = [r["process_name"] for r in cur.fetchall()]
			cur.execute("SELECT item_description FROM items WHERE item_code = %s", (code,))
			row = cur.fetchone()
			descriptions[code] = row["item_description"] if row else None
	finally:
		conn.close()
	return counts, orphans, routes, descriptions


def _frappe_route(code):
	if not frappe.db.exists("MES Item Process Route", code):
		return []
	doc = frappe.get_doc("MES Item Process Route", code)
	return [s.mes_process for s in doc.steps]


def _load_json(path, default):
	if not os.path.exists(path):
		return default
	with open(path, encoding="utf-8-sig") as f:
		return json.load(f)


def run(out=None, items=None):
	out = out or OUT
	if isinstance(items, str):
		items = [x.strip() for x in items.split(",") if x.strip()]
	items = list(items or DEFAULT_ITEMS)

	counts, orphans, src_routes, src_desc = _read_source(items)
	target = {
		"processes": frappe.db.count("MES Process"),
		"items": frappe.db.count("MES Item"),
		"routes": frappe.db.count("MES Item Process Route"),
		"steps": frappe.db.count("MES Item Process Route Step", {"parenttype": "MES Item Process Route"}),
	}
	cases = _load_json(CASES, [])
	results = _load_json(RESULTS, {})

	today = datetime.date.today()
	parts = [
		"<!DOCTYPE html>",
		'<html lang="en"><head><meta charset="utf-8">',
		'<meta name="viewport" content="width=device-width, initial-scale=1">',
		"<title>MES migration: Flask vs Frappe comparison</title>",
		"<style>%s</style></head><body>" % CSS,
		"<header><h1>MES migration: Flask vs Frappe comparison</h1>",
		'<div class="sub">Process Master &middot; %s &middot; site frontend</div></header>'
		% today.strftime("%-d %B %Y"),
	]

	# Record counts
	parts.append("<h2>Record counts</h2>")
	parts.append(
		'<table><thead><tr><th>What</th><th class="num">Flask (MySQL)</th>'
		'<th class="num">Frappe (MariaDB)</th><th>Result</th><th>Why</th></tr></thead><tbody>'
	)
	for key, label in (("processes", "Processes"), ("items", "Items"), ("routes", "Routes"), ("steps", "Route steps")):
		status, why = _count_result(key, counts, target, orphans)
		parts.append(
			'<tr><td>%s</td><td class="num">%s</td><td class="num">%s</td><td>%s</td><td class="why">%s</td></tr>'
			% (label, _fmt(counts[key]), _fmt(target[key]), _count_pill(status), escape(why))
		)
	parts.append("</tbody></table>")
	parts.append(
		'<p class="note">The %s route steps not in Frappe belong to %s item codes that have a route '
		"in Flask but no item record. Flask itself rejects those same %s routes (&ldquo;item not found&rdquo;), "
		"so they were not migrated.</p>"
		% (_fmt(orphans["steps"]), _fmt(orphans["codes"]), _fmt(orphans["codes"]))
	)

	# Route comparison
	parts.append("<h2>Route comparison</h2>")
	for code in items:
		flask_steps = src_routes.get(code) or []
		frappe_steps = _frappe_route(code)
		desc = src_desc.get(code) or frappe.db.get_value("MES Item", code, "item_description")
		same = bool(flask_steps) and flask_steps == frappe_steps
		parts.append(
			'<section class="card"><div class="head"><div><div class="title">%s</div>'
			'<div class="sub">%s</div></div>%s</div>%s</section>'
			% (escape(code), escape(desc or "No description"), _pill("ok" if same else "no"),
				_columns(flask_steps, frappe_steps))
		)

	# Test cases
	parts.append("<h2>Test cases</h2>")
	passing = 0
	for case in cases:
		res = results.get(case["id"]) or {}
		status = res.get("status")
		passing += status == "ok"
		note = res.get("note")
		parts.append(
			'<section class="card"><div class="head"><div><div class="title">%s &middot; %s</div>'
			'<div class="sub">%s</div></div>%s</div><div class="rule">%s</div>%s%s</section>'
			% (escape(case["id"]), escape(case["heading"]), escape(case["scenario"]),
				_pill(status if status in PILLS else None), escape(case["rule"]),
				_columns(res.get("flask"), res.get("frappe")),
				'<p class="note">%s</p>' % escape(note) if note else "")
		)
	parts.append("<footer>%d of %d test cases passing.</footer>" % (passing, len(cases)))
	parts.append("</body></html>")

	os.makedirs(os.path.dirname(out), exist_ok=True)
	with open(out, "w", encoding="utf-8") as f:
		f.write("\n".join(parts))
	print(out)
