#!/usr/bin/env python3
"""Add the Change History dialog to the Vue Process Master page.

Run from apps/mes/frontend/process-master-vue:   python3 patch_history.py
Idempotent, and refuses to write if an anchor is missing.
"""

import sys

PATH = "src/App.vue"

EDITS = [
    (
        "import",
        'import EditItemDialog from "./EditItemDialog.vue";',
        'import EditItemDialog from "./EditItemDialog.vue";\n'
        'import ChangeLogDialog from "./ChangeLogDialog.vue";',
        "ChangeLogDialog.vue",
    ),
    (
        "state",
        "const editOpen = ref(false);",
        "const editOpen = ref(false);\nconst historyOpen = ref(false);\n"
        "\n"
        "function openHistory() {\n"
        "    if (selectedItem.value) {\n"
        "        historyOpen.value = true;\n"
        "    }\n"
        "}",
        "const historyOpen",
    ),
    (
        "button",
        '                            <Button\n'
        '                                label="Edit Item / Process"\n'
        '                                icon="pi pi-pencil"\n'
        '                                size="small"\n'
        '                                @click="openEditItem"\n'
        '                            />',
        '                            <Button\n'
        '                                label="Edit Item / Process"\n'
        '                                icon="pi pi-pencil"\n'
        '                                size="small"\n'
        '                                @click="openEditItem"\n'
        '                            />\n'
        '\n'
        '                            <Button\n'
        '                                label="History"\n'
        '                                icon="pi pi-history"\n'
        '                                size="small"\n'
        '                                severity="secondary"\n'
        '                                outlined\n'
        '                                style="margin-left: 8px"\n'
        '                                @click="openHistory"\n'
        '                            />',
        'label="History"',
    ),
    (
        "dialog",
        '    <EditItemDialog\n'
        '        v-model:visible="editOpen"\n'
        '        :item="selectedItem"\n'
        '        @saved="onItemSaved"\n'
        "    />",
        '    <EditItemDialog\n'
        '        v-model:visible="editOpen"\n'
        '        :item="selectedItem"\n'
        '        @saved="onItemSaved"\n'
        "    />\n"
        "\n"
        "    <ChangeLogDialog\n"
        '        v-model:visible="historyOpen"\n'
        '        :item-code="selectedItem ? selectedItem.item_code : \'\'"\n'
        "    />",
        "<ChangeLogDialog",
    ),
]


def main():
    try:
        src = open(PATH, encoding="utf-8").read()
    except FileNotFoundError:
        sys.exit("Not found: " + PATH + " (run from the process-master-vue folder)")

    applied, skipped = [], []
    for label, anchor, replacement, marker in EDITS:
        if marker in src:
            skipped.append(label)
            continue
        if src.count(anchor) != 1:
            sys.exit(
                "Anchor for '%s' found %d times, expected 1. Nothing written."
                % (label, src.count(anchor))
            )
        src = src.replace(anchor, replacement, 1)
        applied.append(label)

    if applied:
        open(PATH, "w", encoding="utf-8").write(src)
    print("applied:", ", ".join(applied) or "nothing")
    print("already present:", ", ".join(skipped) or "nothing")


if __name__ == "__main__":
    main()
