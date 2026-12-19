import json
import frappe

JMS_LABEL = "Open JMS UI"
JMS_URL = "/mes-app/process-master"

TILES = [
    ("MES Process", "Processes"),
    ("MES Item", "Items"),
    ("MES Item Process Route", "Routes"),
    ("MES BOM Link", "BOM Links"),
    ("MES Job Card", "Job Cards"),
]

CARDS = [
    ("Master Data", ["MES Process", "MES Item", "MES Item Process Route", "MES BOM Link"]),
    ("Job Cards", ["MES Job Card", "MES Job Card Item", "MES Job Card Process Day"]),
]


def build():
    if not frappe.db.exists("Workspace", "MES"):
        print("No workspace named MES. Found:", frappe.get_all("Workspace", pluck="name"))
        return

    ws = frappe.get_doc("Workspace", "MES")
    ws.shortcuts = []
    ws.links = []

    ws.append("shortcuts", {"type": "URL", "label": JMS_LABEL, "url": JMS_URL, "color": "Blue"})
    for dt, label in TILES:
        ws.append("shortcuts", {"type": "DocType", "link_to": dt, "label": label, "color": "Grey"})

    for card, doctypes in CARDS:
        ws.append("links", {"type": "Card Break", "label": card})
        for dt in doctypes:
            ws.append("links", {"type": "Link", "link_type": "DocType", "link_to": dt, "label": dt})

    content = [
        {"id": "h0", "type": "header",
         "data": {"text": "<span class=\"h4\"><b>JMS</b></span>", "col": 12}},
        {"id": "scjms", "type": "shortcut", "data": {"shortcut_name": JMS_LABEL, "col": 4}},
        {"id": "h1", "type": "header",
         "data": {"text": "<span class=\"h4\"><b>Data</b></span>", "col": 12}},
    ]
    for dt, label in TILES:
        content.append({"id": "sc" + dt.replace(" ", ""), "type": "shortcut",
                        "data": {"shortcut_name": label, "col": 3}})
    content.append({"id": "h2", "type": "header",
                    "data": {"text": "<span class=\"h4\"><b>Browse</b></span>", "col": 12}})
    for i, (card, _) in enumerate(CARDS):
        content.append({"id": "cd%d" % i, "type": "card", "data": {"card_name": card, "col": 4}})

    ws.content = json.dumps(content)
    ws.save(ignore_permissions=True)
    frappe.db.commit()
    print("shortcuts:", [s.label for s in ws.shortcuts])
    print("links:", len(ws.links))
