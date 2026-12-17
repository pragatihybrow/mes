"""Generates the Flask vs Frappe comparison page for NMTG MES migration."""
import html
import json
import os
from datetime import date

import frappe

from nmtg_mes.migrate_jms import _src

REPORT_DIR = "/tmp/mes_reports"
RESULTS_FILE = os.path.join(REPORT_DIR, "test_results.json")

TEST_CASES = [
    ("TC-01", "Two steps with the same number",
     "A user edits a route and accidentally numbers two steps as step 1.",
     "PM-03: no two steps in one route may share a step number."),
    ("TC-02", "Route with no steps",
     "A user deletes every step from a route and saves it.",
     "PM-05: a route must have at least one step, and the system never fills in a default route."),
    ("TC-03", "Step numbered zero",
     "A user sets the first step's number to 0.",
     "PM-02: a step number must be greater than zero."),
    ("TC-04", "Step name left blank",
     "A user clears the name of one step and saves.",
     "PM-04: a step name cannot be blank."),
    ("TC-05", "Step name too long",
     "A user pastes a very long description into a step name.",
     "PM-04: a step name cannot exceed 100 characters."),
    ("TC-06", "Route for an item that does not exist",
     "A user saves a route against an item code that is not in the item list.",
     "PM-01: the item must exist before a route can be saved for it."),
    ("TC-07", "Same process used twice",
     "A user builds a route where Slitting appears at step 3 and again at step 6.",
     "PM-06: a process may repeat in one route, and both occurrences are kept."),
    ("TC-08", "Two names that mean the same thing",
     "A user adds both CNC Turning and CNC-Turning to one route.",
     "PM-10: spaces and punctuation are stripped before names are compared, so these clash."),
    ("TC-09", "Name made only of punctuation",
     "A user types --- as a step name.",
     "PM-10: a name that reduces to nothing once punctuation is stripped is refused."),
    ("TC-10", "Extra spaces around a name",
     "A user pastes a name with spaces before and after it.",
     "PM-09: spaces at the start and end are removed before the name is stored."),
    ("TC-11", "Typing CNC Machining",
     "A user types cnc machining as a step name.",
     "PM-14: on save, CNC Machining is renamed to Finish Operation."),
    ("TC-12", "The misspelt 2st Side",
     "A user types CNC Machining 2st Side, the misspelling already in the process list.",
     "PM-14: on save, it is corrected to CNC Machining 2nd Side."),
    ("TC-13", "Typing RM instead of Raw Material",
     "A user types the short form RM as a step name and saves.",
     "PM-12, PM-16, PM-17: RM means Raw Material when compared, but is looked up as written. "
     "If nothing matches, a new process is created."),
    ("TC-14", "Typing a name in capitals",
     "A user types FORGING instead of Forging.",
     "PM-16: the lookup ignores capitals and extra spaces, so the existing process is found."),
    ("TC-15", "A genuinely new process",
     "A user adds a process the factory has never used before.",
     "PM-17: if no process matches the name, a new one is created."),
    ("TC-16", "Name with a slashed o",
     "A user types Forging with a slashed o instead of a plain o.",
     "PM-16: the database treats the two letters as the same, so this clashes with Forging."),
    ("TC-17", "Saving a route twice without changing it",
     "A user opens a route, changes nothing, and saves.",
     "PM-06: saving an unchanged route changes nothing and causes no error."),
    ("TC-18", "Step numbers with a gap",
     "A user numbers steps 1, 2 and 5, leaving a gap.",
     "PM-02 and PM-03 require positive and unique numbers only. Gaps are allowed."),
]

BADGE = {"ok": ("b-ok", "Match"), "no": ("b-no", "Differ"), "wait": ("b-wait", "Not run")}

CSS = """
:root{--ink:#1c1c1a;--muted:#6b6b66;--line:#e2e0da;--paper:#fbfaf7;
--ok-bg:#eaf5ee;--ok-ink:#1d6b45;--ok-line:#bfe0cd;--no-bg:#fdecec;--no-ink:#9c2b2b;
--no-line:#f3c9c9;--wait-bg:#f2f1ed;--wait-ink:#77746c;--wait-line:#ddd9d1;}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);
font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;}
.wrap{max-width:980px;margin:0 auto;padding:40px 28px 72px}
header{border-bottom:2px solid var(--ink);padding-bottom:18px;margin-bottom:30px}
h1{font-size:27px;font-weight:600;margin:0 0 6px}
.sub{color:var(--muted);font-size:14px}
h2{font-size:18px;font-weight:600;margin:38px 0 14px}
table{width:100%;border-collapse:collapse;font-size:15px}
th,td{text-align:left;padding:9px 12px;border-bottom:1px solid var(--line)}
th{font-size:12px;letter-spacing:.07em;text-transform:uppercase;color:var(--muted);font-weight:600}
td.num{text-align:right;font-variant-numeric:tabular-nums}
.card{border:1px solid var(--line);border-radius:10px;background:#fff;padding:20px 22px;margin-bottom:16px}
.card h3{margin:0 0 4px;font-size:17px;font-weight:600}
.scenario{color:var(--muted);font-size:14.5px;margin:0 0 16px}
.rule{font-size:13px;color:var(--muted);background:var(--paper);border-left:3px solid var(--line);
padding:8px 12px;margin:0 0 16px;border-radius:0 4px 4px 0}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:4px}
.pane{border:1px solid var(--line);border-radius:8px;padding:12px 14px;background:var(--paper)}
.pane .lbl{font-size:11px;letter-spacing:.09em;text-transform:uppercase;color:var(--muted);
font-weight:600;margin-bottom:7px}
ol.route{margin:0;padding-left:20px;font-size:14.5px}
ol.route li{padding:1px 0}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13.5px;word-break:break-word}
.badge{display:inline-block;font-size:12.5px;font-weight:600;padding:3px 11px;border-radius:999px;border:1px solid}
.b-ok{background:var(--ok-bg);color:var(--ok-ink);border-color:var(--ok-line)}
.b-no{background:var(--no-bg);color:var(--no-ink);border-color:var(--no-line)}
.b-wait{background:var(--wait-bg);color:var(--wait-ink);border-color:var(--wait-line)}
.head-row{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}
.note{font-size:13.5px;color:var(--muted);margin-top:10px}
.foot{margin-top:46px;padding-top:16px;border-top:1px solid var(--line);font-size:13px;color:var(--muted)}
@media (max-width:640px){.pair{grid-template-columns:1fr}}
"""


def _e(v):
    return html.escape("" if v is None else str(v))


def _badge(status):
    cls, label = BADGE.get(status, BADGE["wait"])
    return '<span class="badge %s">%s</span>' % (cls, label)


def _pane(label, lines):
    if isinstance(lines, list):
        body = '<ol class="route">' + "".join("<li>%s</li>" % _e(x) for x in lines) + "</ol>"
    else:
        body = '<div class="mono">%s</div>' % (_e(lines) if lines else "&mdash;")
    return '<div class="pane"><div class="lbl">%s</div>%s</div>' % (_e(label), body)


def _collect_counts():
    conn = _src()
    try:
        cur = conn.cursor()
        cur.execute("SELECT COUNT(*) AS n FROM processes")
        src_proc = cur.fetchone()["n"]
        cur.execute("SELECT COUNT(*) AS n FROM items")
        src_item = cur.fetchone()["n"]
        cur.execute("SELECT COUNT(DISTINCT item_code) AS n FROM item_processes")
        src_route = cur.fetchone()["n"]
        cur.execute("SELECT COUNT(*) AS n FROM item_processes")
        src_step = cur.fetchone()["n"]
    finally:
        conn.close()
    rows = [
        ("Processes", src_proc, frappe.db.count("MES Process")),
        ("Items", src_item, frappe.db.count("MES Item")),
        ("Routes", src_route, frappe.db.count("MES Item Process Route")),
        ("Route steps", src_step, frappe.db.count("MES Item Process Route Step")),
    ]
    return [(w, a, b, "ok" if a == b else "no") for w, a, b in rows]


def _collect_routes(codes):
    out = []
    if not codes:
        return out
    ph = ",".join(["%s"] * len(codes))
    conn = _src()
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT ip.item_code, p.process_name, i.item_description "
            "FROM item_processes ip JOIN processes p ON p.id = ip.process_id "
            "LEFT JOIN items i ON i.item_code = ip.item_code "
            "WHERE ip.item_code IN (" + ph + ") ORDER BY ip.item_code, ip.step_no, ip.id",
            codes)
        rows = cur.fetchall()
    finally:
        conn.close()
    flask_map, desc = {}, {}
    for r in rows:
        flask_map.setdefault(r["item_code"], []).append(r["process_name"])
        desc[r["item_code"]] = r["item_description"]
    for code in codes:
        a = flask_map.get(code, [])
        if frappe.db.exists("MES Item Process Route", code):
            b = [s.mes_process for s in frappe.get_doc("MES Item Process Route", code).steps]
        else:
            b = []
        out.append({"code": code, "desc": desc.get(code) or "", "flask": a, "frappe": b,
                    "status": "ok" if a == b else "no"})
    return out


def _load_results():
    if os.path.exists(RESULTS_FILE):
        with open(RESULTS_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}


def build_page(counts, routes, tests, subtitle):
    parts = ['<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">',
             '<meta name="viewport" content="width=device-width, initial-scale=1">',
             "<title>MES migration: Flask vs Frappe comparison</title>",
             "<style>%s</style></head><body><div class='wrap'>" % CSS,
             "<header><h1>MES migration: Flask vs Frappe comparison</h1>",
             '<div class="sub">%s</div></header>' % _e(subtitle)]

    parts.append("<h2>Record counts</h2><table><thead><tr><th>What</th>"
                 "<th class='num'>Flask (MySQL)</th><th class='num'>Frappe (MariaDB)</th>"
                 "<th>Result</th></tr></thead><tbody>")
    for what, a, b, status in counts:
        parts.append("<tr><td>%s</td><td class='num'>%s</td><td class='num'>%s</td><td>%s</td></tr>"
                     % (_e(what), "{:,}".format(a), "{:,}".format(b), _badge(status)))
    parts.append("</tbody></table>")

    if routes:
        parts.append("<h2>Route comparison</h2>")
        for r in routes:
            parts.append('<div class="card"><div class="head-row"><div><h3>%s</h3>'
                         '<p class="scenario">%s</p></div>%s</div><div class="pair">%s%s</div></div>'
                         % (_e(r["code"]), _e(r["desc"]), _badge(r["status"]),
                            _pane("Flask", r["flask"]), _pane("Frappe", r["frappe"])))

    parts.append("<h2>Test cases</h2>")
    passed = 0
    for tid, heading, scenario, rule in TEST_CASES:
        res = tests.get(tid, {})
        status = res.get("status", "wait")
        if status == "ok":
            passed += 1
        note = res.get("note")
        parts.append('<div class="card"><div class="head-row"><div>'
                     '<h3>%s &middot; %s</h3><p class="scenario">%s</p></div>%s</div>'
                     '<p class="rule">%s</p><div class="pair">%s%s</div>%s</div>'
                     % (_e(tid), _e(heading), _e(scenario), _badge(status), _e(rule),
                        _pane("Flask", res.get("flask")), _pane("Frappe", res.get("frappe")),
                        ('<p class="note">%s</p>' % _e(note)) if note else ""))

    parts.append('<div class="foot">%d of %d test cases passing. Every result is produced by '
                 "running the same input through both systems and comparing the answers.</div>"
                 % (passed, len(TEST_CASES)))
    parts.append("</div></body></html>")
    return "".join(parts)


def run(out=None, items=None):
    codes = items or ["NAINR0000535"]
    if isinstance(codes, str):
        codes = [c.strip() for c in codes.split(",") if c.strip()]
    counts = _collect_counts()
    routes = _collect_routes(codes)
    tests = _load_results()
    subtitle = "Process Master &middot; %s &middot; site frontend" % date.today().strftime("%d %B %Y")
    page = build_page(counts, routes, tests, subtitle)
    os.makedirs(REPORT_DIR, exist_ok=True)
    path = out or os.path.join(REPORT_DIR, "comparison.html")
    with open(path, "w", encoding="utf-8") as f:
        f.write(page)
    print("counts:", counts)
    print("routes compared:", len(routes))
    print("test results loaded:", len(tests), "of", len(TEST_CASES))
    print(path)