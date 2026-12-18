import { cellKey, clamp, cleanFormat, cleanLayout, cleanRule, defaultLayout, orderedKeys, ruleMatches }
    from "./purchase_planning_layout.mjs";

const table = document.getElementById("rawMaterialTable");
const panel = document.getElementById("purchaseCustomize");
const launch = document.getElementById("purchaseCustomizeButton");

if (table && panel && launch) {
    table.addEventListener("purchase:columns-ready", initialize, { once: true });
}

function initialize() {
    table.dataset.purchaseCustomizeReady = "true";
    const controls = Object.fromEntries([...panel.querySelectorAll("[data-pp]")].map(el => [el.dataset.pp, el]));
    const formatControls = [...panel.querySelectorAll("[data-format]")];
    const header = table.tHead.rows[0];
    const body = table.tBodies[0];
    const fieldOf = cell => [...cell.classList].find(name => name.startsWith("col-"));
    const headings = new Map([...header.cells].map(cell => [fieldOf(cell), cell]));
    const fields = [...headings.keys()];
    const labels = new Map([...headings].map(([key, cell]) => [key, cell.textContent.trim()]));
    const originalRows = [...body.rows];
    const records = new Map(originalRows.filter(row => row.dataset.purchaseRecord)
        .map(row => [row.dataset.purchaseRecord, row]));
    const cells = new Map(originalRows.map(row => [row, new Map([...row.cells].map(cell => [fieldOf(cell), cell]))]));
    const cellRefs = new Map([...records].flatMap(([key, row]) =>
        [...cells.get(row)].map(([field, cell]) => [cellKey(key, field), { row: key, field, cell }])
    ));
    const keyByCell = new Map([...cellRefs].map(([key, value]) => [value.cell, key]));
    const storeKey = "JMS_PURCHASE_PLANNING_UI_V1:" + encodeURIComponent(table.dataset.purchaseUser || "local");
    const selected = new Set();
    const originalStyles = new WeakMap();
    const formattedElements = new Set();
    const editorTargets = "button, input, textarea, select, a, label, [contenteditable]";
    const styleNames = {
        fontFamily: "font-family", fontSize: "font-size", fontWeight: "font-weight", fontStyle: "font-style",
        textDecoration: "text-decoration", color: "color", backgroundColor: "background-color",
        textAlign: "text-align", verticalAlign: "vertical-align", whiteSpace: "white-space",
        borderStyle: "border-style", borderWidth: "border-width", borderColor: "border-color", padding: "padding"
    };
    const pxFields = new Set(["fontSize", "borderWidth", "padding"]);
    const textFields = new Set(["fontFamily", "fontSize", "fontWeight", "fontStyle", "textDecoration", "color", "whiteSpace"]);
    const importedWidths = Object.fromEntries([...headings].flatMap(([field, cell]) => {
        const width = parseFloat(cell.style.width);
        return Number.isFinite(width) ? [[field, width]] : [];
    }));
    const layouts = new Map([["my", { name: "My Layout", data: cleanLayout({ widths: importedWidths }, fields) }]]);
    let activeId = "my";
    let copiedFormat = null;
    let storageWarning = false;
    let rowDrag = null;
    let hoverRow = null;
    let dragSource = null;
    let frozenFrame = 0;
    let geometryFrame = 0;

    const toast = (message, tone = "success") => window.ERP.toast(message, tone);
    const activeLayout = () => layouts.get(activeId)?.data || defaultLayout();

    try {
        const saved = JSON.parse(localStorage.getItem(storeKey) || "null");
        if (Array.isArray(saved?.layouts)) {
            for (const record of saved.layouts.slice(0, 40)) {
                if (!record || typeof record.id !== "string" || !/^(my|layout-[a-z0-9-]+)$/.test(record.id) ||
                    typeof record.name !== "string" || !record.name.trim()) continue;
                layouts.set(record.id, { name: record.name.trim().slice(0, 64), data: cleanLayout(record.data, fields) });
            }
            if (saved.activeId === "default" || layouts.has(saved.activeId)) activeId = saved.activeId;
        }
    } catch { /* Browser preferences are optional. */ }

    function persist() {
        try {
            localStorage.setItem(storeKey, JSON.stringify({
                activeId, layouts: [...layouts].map(([id, value]) => ({ id, ...value }))
            }));
        } catch {
            if (!storageWarning) toast("Layout changes apply for this session. Browser storage is unavailable.", "warning");
            storageWarning = true;
        }
    }

    function createLayout(name, layout) {
        if (layouts.size >= 40) {
            toast("Remove a custom layout before saving another.", "warning");
            return null;
        }
        const suffix = [...crypto.getRandomValues(new Uint8Array(12))]
            .map(byte => byte.toString(16).padStart(2, "0")).join("");
        const id = "layout-" + suffix;
        const record = { name: name.slice(0, 64), data: cleanLayout(layout, fields) };
        layouts.set(id, record);
        activeId = id;
        return record;
    }

    function modify(change, render = apply) {
        const record = layouts.get(activeId) || createLayout("NMTG copy", defaultLayout());
        if (!record) return;
        change(record.data);
        persist();
        render();
    }

    function setOptions(select, options, preferred) {
        select.replaceChildren(...options.map(([value, label]) => new Option(label, value)));
        if (options.some(([value]) => value === preferred)) select.value = preferred;
    }

    const fieldOptions = fields.map(field => [field, labels.get(field)]);
    setOptions(controls.column, fieldOptions);
    setOptions(controls.ruleColumn, fieldOptions);
    setOptions(controls.row, [...records].map(([record]) => [record, JSON.parse(record).filter(Boolean).join(" · ")]));

    function updateControls() {
        const layout = activeLayout();
        const field = controls.column.value;
        controls.defaultHeight.value = layout.rowHeight ?? "";
        controls.rowHeight.value = layout.heights[controls.row.value] ?? "";
        controls.width.value = layout.widths[field] ?? "";
        controls.columnVisible.checked = !layout.hidden.includes(field);
        controls.columnFrozen.checked = layout.frozen.includes(field);
        controls.selectionStatus.textContent = selected.size + (selected.size === 1 ? " cell selected" : " cells selected");
        setOptions(controls.layout, [["default", "Default NMTG Layout"], ...[...layouts].map(([id, item]) => [id, item.name])], activeId);
        panel.querySelector('[data-pp-action="delete"]').disabled = ["default", "my"].includes(activeId);
        panel.querySelector('[data-pp-action="rename"]').disabled = activeId === "default";
        controls.ruleList.replaceChildren(...layout.rules.map((rule, index) => {
            const element = document.createElement("li");
            const condition = { gt: ">", lt: "<", contains: "contains", blank: "is blank" }[rule.match];
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = "Remove";
            button.dataset.ppAction = "removeRule";
            button.dataset.index = index;
            element.append(labels.get(rule.field) + " " + condition + " " + rule.value + " ", button);
            return element;
        }));
    }

    function formatFor(layout, record, field) {
        return { ...layout.formats.table, ...layout.formats.columns[field],
            ...layout.formats.rows[record], ...layout.formats.cells[cellKey(record, field)] };
    }

    function style(element, property, value) {
        if (!originalStyles.has(element)) originalStyles.set(element, new Map());
        const properties = originalStyles.get(element);
        if (!properties.has(property)) properties.set(property, [
            element.style.getPropertyValue(property), element.style.getPropertyPriority(property)
        ]);
        formattedElements.add(element);
        element.style.setProperty(property, value, "important");
    }

    function clearFormattingStyles() {
        for (const element of formattedElements) {
            for (const [property, [value, priority]] of originalStyles.get(element)) {
                if (value) element.style.setProperty(property, value, priority);
                else element.style.removeProperty(property);
            }
            originalStyles.delete(element);
        }
        formattedElements.clear();
    }

    function applyFormat(element, format) {
        const text = element.querySelectorAll(".planning-view-v6 span, .erp-edit-history-v1 > div");
        for (const [name, value] of Object.entries(format)) {
            const property = styleNames[name];
            const cssValue = pxFields.has(name) ? value + "px" : value;
            if (name === "padding") {
                style(element, "--pp-padding-block", "min(" + cssValue + ", max(1px, (var(--pp-height, 250px) - 29px) / 2))");
                style(element, "padding-block", "var(--pp-padding-block)");
                style(element, "padding-inline", cssValue);
            } else {
                style(element, property, cssValue);
            }
            if (textFields.has(name)) {
                text.forEach(node => {
                    style(node, property, cssValue);
                    if (name === "whiteSpace" && value === "normal") style(node, "-webkit-line-clamp", "unset");
                });
            }
        }
    }

    function readValue(cell) {
        return (cell.querySelector(".planning-remark-value-v6, .planning-stock-value-v6, .rm-receipt-state")
            || cell).textContent.trim();
    }

    function renderFormatting() {
        const layout = activeLayout();
        clearFormattingStyles();
        for (const [field, head] of headings) {
            applyFormat(head, { ...layout.formats.table, ...layout.formats.columns[field] });
        }
        for (const [row, map] of cells) {
            for (const [field, cell] of map) {
                if (!field) continue;
                const format = formatFor(layout, row.dataset.purchaseRecord || "", field);
                if (row.dataset.purchaseRecord) {
                    for (const rule of layout.rules) {
                        if (rule.field === field && ruleMatches(rule, readValue(cell))) {
                            format.backgroundColor = rule.color;
                        }
                    }
                }
                applyFormat(cell, format);
                cell.classList.toggle("pp-selected", selected.has(keyByCell.get(cell)));
            }
        }
    }

    function resizeRow(row, height) {
        if (height == null) {
            if (!row.hasAttribute("data-pp-height")) return;
            row.removeAttribute("data-pp-height");
            row.style.removeProperty("height");
            row.style.removeProperty("--pp-height");
            for (const cell of row.cells) {
                const content = cell.firstElementChild;
                if (content?.classList.contains("pp-cell-content")) content.replaceWith(...content.childNodes);
            }
            return;
        }
        if (!row.hasAttribute("data-pp-height")) {
            for (const cell of row.cells) {
                const content = document.createElement("div");
                content.className = "pp-cell-content";
                content.append(...cell.childNodes);
                cell.append(content);
            }
        }
        row.dataset.ppHeight = "";
        row.style.setProperty("--pp-height", height + "px");
        row.style.setProperty("height", height + "px", "important");
    }

    function renderRows() {
        const layout = activeLayout();
        const rowKeys = orderedKeys(layout.rows, [...records.keys()]);
        const desired = [...originalRows.filter(row => !row.dataset.purchaseRecord), ...rowKeys.map(key => records.get(key))];
        if (desired.some((row, index) => row !== body.rows[index])) body.append(...desired);
        records.forEach((row, key) => resizeRow(row, layout.heights[key] ?? layout.rowHeight));
    }

    function renderColumns() {
        const layout = activeLayout();
        const order = orderedKeys(layout.columns, fields);
        const frozen = order.filter(field => layout.frozen.includes(field) && !layout.hidden.includes(field));
        const displayed = [...frozen, ...order.filter(field => !frozen.includes(field))];
        const changed = displayed.some((field, index) => headings.get(field) !== header.cells[index]);
        if (changed) window.reorderPurchasePlanningColumns(() => {
            header.append(...displayed.map(field => headings.get(field)));
            cells.forEach((map, row) => row.append(...displayed.map(field => map.get(field)).filter(Boolean)));
        });
        for (const [field, head] of headings) {
            for (const cell of [head, ...[...cells.values()].map(map => map.get(field)).filter(Boolean)]) {
                cell.style.display = layout.hidden.includes(field) ? "none" : "";
                const fixedWidth = layout.widths[field];
                for (const property of ["width", "min-width", "max-width"]) {
                    if (fixedWidth) cell.style.setProperty(property, fixedWidth + "px", "important");
                    else cell.style.removeProperty(property);
                }
            }
        }
        table.style.removeProperty("width");
        table.style.removeProperty("min-width");
        scheduleFreeze();
    }

    function renderFreeze() {
        for (const cell of table.querySelectorAll(".pp-frozen")) {
            cell.classList.remove("pp-frozen");
            cell.style.removeProperty("--pp-frozen-left");
        }
        const layout = activeLayout();
        let left = 0;
        for (const head of header.cells) {
            const field = fieldOf(head);
            if (!layout.frozen.includes(field) || layout.hidden.includes(field)) continue;
            for (const cell of [head, ...[...cells.values()].map(map => map.get(field)).filter(Boolean)]) {
                cell.style.setProperty("--pp-frozen-left", left + "px");
                cell.classList.add("pp-frozen");
            }
            left += head.getBoundingClientRect().width;
        }
    }

    function scheduleFreeze() {
        if (frozenFrame) return;
        frozenFrame = requestAnimationFrame(() => {
            frozenFrame = 0;
            renderFreeze();
        });
    }

    function apply() {
        renderColumns();
        renderRows();
        renderFormatting();
        updateControls();
    }

    function setHover(row) {
        if (hoverRow === row) return;
        hoverRow?.classList.remove("pp-row-target");
        hoverRow = row;
        row?.classList.add("pp-row-target");
    }

    function resizeTarget(event) {
        if (event.pointerType !== "mouse" || event.target.closest(editorTargets + ", .pp-grip")) return null;
        const row = event.target.closest("tr[data-purchase-record]");
        if (!row) return null;
        const box = row.getBoundingClientRect();
        return box.bottom - event.clientY >= 0 && box.bottom - event.clientY <= 5 ? row : null;
    }

    table.addEventListener("pointerdown", event => {
        if (event.button !== 0) return;
        const row = resizeTarget(event);
        if (!row) return;
        const record = layouts.get(activeId) || createLayout("NMTG copy", defaultLayout());
        if (!record) return;
        event.preventDefault();
        const key = row.dataset.purchaseRecord;
        rowDrag = { row, key, pointer: event.pointerId, start: event.clientY,
            height: row.getBoundingClientRect().height, next: null };
        table.setPointerCapture(event.pointerId);
        setHover(row);
        document.body.classList.add("pp-row-resizing");
    });
    table.addEventListener("pointermove", event => {
        if (!rowDrag) {
            setHover(resizeTarget(event));
            return;
        }
        if (event.pointerId !== rowDrag.pointer) return;
        rowDrag.next = clamp(rowDrag.height + event.clientY - rowDrag.start, 32, 250);
        if (!geometryFrame) geometryFrame = requestAnimationFrame(() => {
            geometryFrame = 0;
            if (rowDrag) resizeRow(rowDrag.row, rowDrag.next);
        });
    });
    table.addEventListener("pointerleave", () => { if (!rowDrag) setHover(null); });
    function finishResize(event) {
        if (!rowDrag || event.pointerId !== rowDrag.pointer) return;
        const drag = rowDrag;
        rowDrag = null;
        cancelAnimationFrame(geometryFrame);
        geometryFrame = 0;
        document.body.classList.remove("pp-row-resizing");
        setHover(null);
        if (event.type === "pointerup" && drag.next !== null) {
            modify(layout => { layout.heights[drag.key] = drag.next; }, () => {
                resizeRow(drag.row, drag.next);
                updateControls();
            });
        } else {
            const layout = activeLayout();
            resizeRow(drag.row, layout.heights[drag.key] ?? layout.rowHeight);
        }
    }
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
        table.addEventListener(type, finishResize);
    }

    table.addEventListener("purchase:column-width", event => {
        const entries = [...header.cells].filter(cell => cell.getBoundingClientRect().width > 0)
            .map(cell => [fieldOf(cell), clamp(cell.getBoundingClientRect().width, 55, 1600)]);
        modify(layout => { Object.assign(layout.widths, Object.fromEntries(entries)); }, () => {
            scheduleFreeze();
            updateControls();
        });
    });

    function grip(element, kind, key) {
        const span = document.createElement("span");
        span.className = "pp-grip";
        span.draggable = true;
        span.title = kind === "columns" ? "Drag to reorder column" : "Drag to reorder row visually";
        span.dataset.kind = kind;
        span.dataset.key = key;
        element.prepend(span);
    }
    for (const [field, head] of headings) grip(head, "columns", field);
    for (const [key, row] of records) grip(cells.get(row).get("col-sr") || row.cells[0], "rows", key);

    function dropTarget(event) {
        return dragSource?.kind === "columns"
            ? event.target.closest("th") : event.target.closest("tr[data-purchase-record]");
    }
    function endDrag() {
        dragSource = null;
        table.querySelectorAll(".pp-drop").forEach(node => node.classList.remove("pp-drop"));
    }
    table.addEventListener("dragstart", event => {
        const handle = event.target.closest(".pp-grip");
        if (!handle) return;
        dragSource = handle.dataset;
        event.dataTransfer.setData("text/plain", handle.dataset.key);
        event.dataTransfer.effectAllowed = "move";
    });
    table.addEventListener("dragover", event => {
        if (!dragSource) return;
        const target = dropTarget(event);
        if (!target) return;
        event.preventDefault();
        table.querySelector(".pp-drop")?.classList.remove("pp-drop");
        target.classList.add("pp-drop");
    });
    table.addEventListener("drop", event => {
        if (!dragSource) return;
        const target = dropTarget(event);
        if (!target) return;
        event.preventDefault();
        const { kind, key } = dragSource;
        const to = kind === "columns" ? fieldOf(target) : target.dataset.purchaseRecord;
        endDrag();
        if (!to || to === key) return;
        const rect = target.getBoundingClientRect();
        const after = kind === "columns" ? event.clientX > rect.left + rect.width / 2 : event.clientY > rect.top + rect.height / 2;
        modify(layout => {
            const original = kind === "columns" ? [...header.cells].map(fieldOf) : [...body.rows].map(row => row.dataset.purchaseRecord).filter(Boolean);
            const order = original.filter(value => value !== key);
            order.splice(order.indexOf(to) + Number(after), 0, key);
            layout[kind] = order;
        });
    });
    table.addEventListener("dragend", endDrag);

    table.addEventListener("click", event => {
        if (!controls.selectCells.checked || event.target.closest(editorTargets + ", .pp-grip")) return;
        const cell = event.target.closest("td");
        const key = keyByCell.get(cell);
        if (!key) return;
        if (!event.ctrlKey && !event.metaKey && !event.shiftKey) selected.clear();
        if (selected.has(key)) selected.delete(key);
        else selected.add(key);
        controls.row.value = cellRefs.get(key).row;
        controls.column.value = cellRefs.get(key).field;
        renderFormatting();
        updateControls();
    });

    function toggleDrawer(open) {
        if (open) {
            window.ERP.openDrawer(panel.id);
            panel.inert = false;
            launch.setAttribute("aria-expanded", "true");
        } else {
            window.ERP.closeDrawer(panel.id);
            panel.inert = true;
            launch.setAttribute("aria-expanded", "false");
        }
        table.closest("#purchasePlanningPanel").classList.toggle("pp-open", open);
        if (open) panel.querySelector("[data-pp-action=close]").focus();
        else {
            for (const key of ["selectCells", "dragColumns", "dragRows"]) controls[key].checked = false;
            table.classList.remove("pp-selecting", "pp-column-drag", "pp-row-drag");
            selected.clear();
            renderFormatting();
            updateControls();
            launch.focus();
        }
        scheduleFreeze();
    }

    launch.hidden = false;
    launch.addEventListener("click", () => toggleDrawer(!panel.classList.contains("open")));
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && panel.classList.contains("open") && panel.contains(document.activeElement)) {
            toggleDrawer(false);
        }
    });
    new MutationObserver(() => {
        if (!table.closest("#purchasePlanningPanel").classList.contains("active") && panel.classList.contains("open")) {
            toggleDrawer(false);
        }
    }).observe(table.closest("#purchasePlanningPanel"), { attributes: true, attributeFilter: ["class"] });
    new ResizeObserver(scheduleFreeze).observe(table);
    new MutationObserver(changes => {
        if (activeLayout().rules.length && changes.some(change =>
            change.target.nodeType === Node.TEXT_NODE || change.target.closest?.(".rm-receipt-state"))) {
            renderFormatting();
        }
    }).observe(body, { childList: true, characterData: true, subtree: true });

    panel.addEventListener("change", event => {
        const colorTarget = event.target.dataset.formatColor;
        if (colorTarget) {
            panel.querySelector('[data-format="' + colorTarget + '"]').value = event.target.value;
            return;
        }
        const format = event.target.dataset.format;
        if (format === "color" || format === "backgroundColor") {
            const normalized = cleanFormat({ [format]: event.target.value })[format];
            if (normalized) panel.querySelector('[data-format-color="' + format + '"]').value = normalized;
            return;
        }
        const key = event.target.dataset.pp;
        const field = controls.column.value;
        const row = controls.row.value;
        if (key === "layout") {
            activeId = controls.layout.value;
            persist();
            apply();
        } else if (key === "column" || key === "row") {
            updateControls();
        } else if (key === "selectCells" || key === "dragColumns" || key === "dragRows") {
            const classes = { selectCells: "pp-selecting", dragColumns: "pp-column-drag", dragRows: "pp-row-drag" };
            table.classList.toggle(classes[key], event.target.checked);
        } else if (key === "columnVisible") {
            if (!event.target.checked && fields.length - activeLayout().hidden.length <= 1) {
                toast("Keep at least one column visible.", "warning");
                updateControls();
                return;
            }
            modify(layout => {
                layout.hidden = event.target.checked ? layout.hidden.filter(item => item !== field) : [...layout.hidden, field];
            });
        } else if (key === "columnFrozen") {
            modify(layout => {
                layout.frozen = event.target.checked ? [...layout.frozen, field] : layout.frozen.filter(item => item !== field);
            });
        } else if (["defaultHeight", "rowHeight", "width"].includes(key)) {
            const raw = event.target.value;
            if (key === "rowHeight" && !row) return;
            modify(layout => {
                if (key === "defaultHeight") layout.rowHeight = raw === "" ? null : clamp(Number(raw), 32, 250);
                if (key === "rowHeight") {
                    if (raw === "") delete layout.heights[row];
                    else layout.heights[row] = clamp(Number(raw), 32, 250);
                }
                if (key === "width") {
                    if (raw === "") delete layout.widths[field];
                    else layout.widths[field] = clamp(Number(raw), 55, 1600);
                }
            });
        }
    });

    function formatTargets(scope) {
        if (scope === "table") return ["table"];
        if (scope === "rows") return controls.row.value ? [controls.row.value] : [];
        if (scope === "columns") return [controls.column.value];
        return [...selected];
    }

    function writeFormat(format, reset = false) {
        const scope = controls.scope.value;
        const targets = formatTargets(scope);
        if (!targets.length) {
            toast("Select a cell or record first.", "warning");
            return;
        }
        modify(layout => {
            if (scope === "table") {
                layout.formats.table = reset ? {} : { ...layout.formats.table, ...format };
                return;
            }
            for (const key of targets) {
                if (reset) delete layout.formats[scope][key];
                else layout.formats[scope][key] = { ...layout.formats[scope][key], ...format };
            }
        }, () => {
            renderFormatting();
            updateControls();
        });
    }

    function copyFormatting() {
        const scope = controls.scope.value;
        const key = formatTargets(scope)[0];
        if (!key) {
            toast("Select a cell or record first.", "warning");
            return;
        }
        const layout = activeLayout();
        copiedFormat = scope === "table" ? { ...layout.formats.table }
            : scope === "cells" ? formatFor(layout, cellRefs.get(key).row, cellRefs.get(key).field)
            : { ...layout.formats.table, ...layout.formats[scope][key] };
        toast("Formatting copied.");
    }

    function exportLayout() {
        const name = layouts.get(activeId)?.name || "Default NMTG Layout";
        const file = new Blob([JSON.stringify({ schema: 1, table: "purchase-planning", name, layout: activeLayout() }, null, 2)],
            { type: "application/json" });
        const href = URL.createObjectURL(file);
        const link = Object.assign(document.createElement("a"), { href, download: "purchase-planning-layout.json" });
        link.click();
        setTimeout(() => URL.revokeObjectURL(href), 1000);
    }

    controls.importFile.addEventListener("change", async () => {
        const file = controls.importFile.files[0];
        controls.importFile.value = "";
        if (!file) return;
        try {
            if (file.size > 2 * 1024 * 1024) throw new Error("Layout files must be 2 MiB or smaller.");
            const imported = JSON.parse(await file.text());
            if (imported.schema !== 1 || imported.table !== "purchase-planning" ||
                !imported.layout || typeof imported.layout !== "object" || Array.isArray(imported.layout)) {
                throw new Error("Select a Purchase Planning layout file.");
            }
            if (!createLayout(String(imported.name || "Imported Layout"), imported.layout)) return;
            persist();
            apply();
            toast("Layout imported.");
        } catch (error) {
            toast(error instanceof SyntaxError ? "The layout file is not valid JSON." : error.message, "error");
        }
    });

    panel.addEventListener("click", event => {
        const button = event.target.closest("[data-pp-action]");
        if (!button) return;
        const action = button.dataset.ppAction;
        const field = controls.column.value;
        const row = controls.row.value;
        const name = controls.layoutName.value.trim();
        if (action === "close") toggleDrawer(false);
        if (action === "fitColumn") table.dispatchEvent(new CustomEvent("purchase:fit-column", {
            detail: headings.get(field).cellIndex
        }));
        if (action === "resetWidth") modify(layout => { delete layout.widths[field]; });
        if (action === "resetRow") modify(layout => { delete layout.heights[row]; });
        if (action === "resetHeights") modify(layout => { layout.heights = {}; layout.rowHeight = null; });
        if (action === "fitRow" && records.has(row)) {
            const element = records.get(row);
            if (!element.getClientRects().length) {
                toast("Clear filters to auto-fit this record.", "warning");
                return;
            }
            resizeRow(element, null);
            const measured = clamp(element.getBoundingClientRect().height, 32, 250);
            modify(layout => { layout.heights[row] = measured; });
        }
        if (action === "applyFormat") writeFormat(cleanFormat(Object.fromEntries(
            formatControls.map(control => [control.dataset.format, control.value])
        )));
        if (action === "resetFormat") writeFormat({}, true);
        if (action === "copyFormat") copyFormatting();
        if (action === "pasteFormat") {
            if (copiedFormat) writeFormat(copiedFormat);
            else toast("Copy formatting first.", "warning");
        }
        if (action === "addRule") {
            const rule = cleanRule({ field: controls.ruleColumn.value, match: controls.ruleMatch.value,
                value: controls.ruleValue.value, color: controls.ruleColor.value }, fields);
            if (rule && activeLayout().rules.length < 100) modify(layout => { layout.rules.push(rule); });
            else toast("Enter a matching value or remove an existing rule.", "warning");
        }
        if (action === "removeRule") modify(layout => { layout.rules.splice(Number(button.dataset.index), 1); });
        if (action === "saveAs" || action === "duplicate") {
            if (!name && action === "saveAs") {
                toast("Enter a layout name.", "warning");
                return;
            }
            if (!createLayout(name || (layouts.get(activeId)?.name || "Default NMTG Layout") + " copy", activeLayout())) return;
            controls.layoutName.value = "";
            persist();
            apply();
            toast("Layout saved.");
        }
        if (action === "rename" && layouts.has(activeId)) {
            if (!name) {
                toast("Enter a layout name.", "warning");
                return;
            }
            layouts.get(activeId).name = name;
            controls.layoutName.value = "";
            persist();
            updateControls();
        }
        if (action === "delete" && !["my", "default"].includes(activeId)) {
            layouts.delete(activeId);
            activeId = "my";
            persist();
            apply();
        }
        if (action === "default") {
            activeId = "default";
            persist();
            apply();
        }
        if (action === "resetAll") {
            if (layouts.has(activeId)) layouts.get(activeId).data = defaultLayout();
            persist();
            apply();
        }
        if (action === "import") controls.importFile.click();
        if (action === "export") exportLayout();
    });

    apply();
}

