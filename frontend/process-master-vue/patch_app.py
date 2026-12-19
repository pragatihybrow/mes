#!/usr/bin/env python3
"""Add Edit Item / Process to the Vue Process Master page.

Run from apps/mes/frontend/process-master-vue:

    python3 patch_app.py

Idempotent: running it twice changes nothing. Fails loudly rather than
corrupting the file if an anchor is missing.
"""

import sys

PATH = "src/App.vue"

EDITS = [
    (
        "import",
        'import Button from "primevue/button";',
        'import Button from "primevue/button";\n'
        'import EditItemDialog from "./EditItemDialog.vue";',
        "EditItemDialog.vue",
    ),
    (
        "state",
        'const sideMode = ref("");',
        'const sideMode = ref("");\n'
        "\n"
        "const editOpen = ref(false);\n"
        "\n"
        "function openEditItem() {\n"
        "    if (selectedItem.value) {\n"
        "        editOpen.value = true;\n"
        "    }\n"
        "}\n"
        "\n"
        "async function onItemSaved() {\n"
        "    const code =\n"
        "        selectedItem.value &&\n"
        "        selectedItem.value.item_code;\n"
        "    if (code) {\n"
        "        await loadItemDetail(code);\n"
        "    }\n"
        "    await loadStats();\n"
        "}",
        "const editOpen",
    ),
    (
        "edit button",
        '                        <div class="pmv-info-grid">',
        '                        <div\n'
        '                            class="pmv-detail-actions"\n'
        '                            style="margin: 12px 0 4px"\n'
        '                        >\n'
        '                            <Button\n'
        '                                label="Edit Item / Process"\n'
        '                                icon="pi pi-pencil"\n'
        '                                size="small"\n'
        '                                @click="openEditItem"\n'
        '                            />\n'
        '                        </div>\n'
        '\n'
        '                        <div class="pmv-info-grid">',
        "pmv-detail-actions",
    ),
    (
        "dialog",
        "\n</template>",
        "\n    <EditItemDialog\n"
        '        v-model:visible="editOpen"\n'
        '        :item="selectedItem"\n'
        '        @saved="onItemSaved"\n'
        "    />\n"
        "\n</template>",
        "<EditItemDialog",
    ),
]


def main():
    try:
        src = open(PATH, encoding="utf-8").read()
    except FileNotFoundError:
        sys.exit("Not found: " + PATH + " (run this from the process-master-vue folder)")

    applied, skipped = [], []
    for label, anchor, replacement, marker in EDITS:
        if marker in src:
            skipped.append(label)
            continue
        count = src.count(anchor)
        if count != 1:
            sys.exit(
                "Anchor for '%s' found %d times, expected 1. Nothing written.\n  %r"
                % (label, count, anchor[:60])
            )
        src = src.replace(anchor, replacement, 1)
        applied.append(label)

    if applied:
        open(PATH, "w", encoding="utf-8").write(src)

    print("applied:", ", ".join(applied) or "nothing")
    print("already present:", ", ".join(skipped) or "nothing")


if __name__ == "__main__":
    main()
