import json
import frappe

LABEL = "Open JMS UI"


def add():
    ws = frappe.get_doc("Workspace", "MES")
    if not any(s.label == LABEL for s in ws.shortcuts):
        ws.append("shortcuts", {
            "type": "URL",
            "label": LABEL,
            "url": "/mes-app/process-master",
            "color": "Blue",
        })
    content = json.loads(ws.content or "[]")
    has = any((b.get("data") or {}).get("shortcut_name") == LABEL for b in content)
    if not has:
        content.insert(0, {"id": "jmsui", "type": "shortcut",
                           "data": {"shortcut_name": LABEL, "col": 4}})
    ws.content = json.dumps(content)
    ws.save(ignore_permissions=True)
    frappe.db.commit()
    print("shortcuts now:", [s.label for s in ws.shortcuts])
