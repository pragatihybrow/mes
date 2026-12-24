<script setup>
import {
    computed,
    onMounted,
    ref,
    watch
} from "vue";

import Button from "primevue/button";
import EditItemDialog from "./EditItemDialog.vue";
import ChangeLogDialog from "./ChangeLogDialog.vue";
import InputText from "primevue/inputtext";
import Message from "primevue/message";
import ProgressSpinner from "primevue/progressspinner";
import Select from "primevue/select";
import Skeleton from "primevue/skeleton";
import Tag from "primevue/tag";
import Tree from "primevue/tree";


/* =========================================================
   STATE
========================================================= */

const loading = ref(false);
const detailLoading = ref(false);
const flowLoading = ref(false);

const errorMessage = ref("");

const treeNodes = ref([]);
const expandedKeys = ref({});
const selectionKeys = ref({});

const selectedItem = ref(null);

const sideMode = ref("");

/* ---------------------------------------------------------
   CNC / VMC shop planning. The master holds the agreed
   standard for ONE piece, set by a person. Past runs are
   shown as reference and never become a master value on
   their own.
--------------------------------------------------------- */

const shopSteps = ref({});
const shopOpen = ref({});
const shopDraft = ref({});
const shopError = ref({});
const shopSaving = ref(false);
const machineOptions = ref([]);
const toolOptions = ref([]);

function splitSeconds(total) {
    const n = Number(total) || 0;
    return { min: Math.floor(n / 60), sec: n % 60 };
}

function fmtSeconds(total) {
    const n = Number(total) || 0;
    if (!n) return "-";
    const m = Math.floor(n / 60);
    const s = n % 60;
    return m ? m + "m " + s + "s" : s + "s";
}

function isShopStep(stepNo) {
    const s = shopSteps.value[stepNo];
    return !!(s && s.is_shop_process);
}

<<<<<<< HEAD
function machineLabel(id, name) {
    return name && name !== id ? id + " - " + name : id;
}

function mainMachine(stepNo) {
    const s = shopSteps.value[stepNo];
    if (!s) return "";
    const rows = s.machines || [];
    const main = rows.find((m) => m.is_main);
    if (main) return machineLabel(main.machine, main.machine_name);
    return !rows.length && s.workstation
        ? machineLabel(s.workstation, s.workstation_name)
        : "";
}

function alternateMachines(stepNo) {
    const s = shopSteps.value[stepNo];
    return ((s && s.machines) || [])
        .filter((m) => !m.is_main)
        .map((m) => machineLabel(m.machine, m.machine_name))
        .join(", ");
}

function stepDetails(stepNo) {
    const s = shopSteps.value[stepNo];
    if (!s) return [];

    const show = (value, unit = "") => (value ? value + unit : "-");
    return [
        ["Machine", show(mainMachine(stepNo))],
        ["Alternate Machines", show(alternateMachines(stepNo))],
        ["Operation Time", show(s.time_in_mins, " min")],
        ["Setup", show(s.setup_minutes, " min")],
        ["Cycle", show(s.cycle_seconds, " sec")],
        ["Load / Unload", show(s.load_unload_seconds, " sec")],
        ["Inspect Every (pcs)", show(s.inspection_every_pcs)],
        ["Inspect Every (min)", show(s.inspection_every_min)],
        ["Tool Change Every (pcs)", show(s.tool_change_every_pcs)],
        ["Tool Change Every (min)", show(s.tool_change_every_min)],
        ["Fixture", show(s.fixture)],
        ["Plan With", show(s.plan_with)]
    ];
=======
function shortTime(total) {
    const n = Number(total) || 0;
    const m = Math.floor(n / 60);
    const s = n % 60;
    if (m && s) return m + "m " + s + "s";
    if (m) return m + "m";
    return s + "s";
>>>>>>> nmtg-upstream/main
}

function shopSummary(stepNo) {
    const s = shopSteps.value[stepNo];
    if (!s) return "not set";

    const parts = [];
    if (s.setup_minutes) {
        parts.push(s.setup_minutes + "m setup");
    }
    if (s.cycle_seconds || s.load_unload_seconds) {
        parts.push(shortTime(s.cycle_seconds) + " cycle");
        parts.push(shortTime(s.load_unload_seconds) + " load");
    }

    const tail = [];
    const main = (s.machines || []).find((m) => m.is_main);
    if (main) {
        const alts = (s.machines || []).length - 1;
        tail.push(main.machine
            + (main.machine_name ? " " + main.machine_name : "")
            + (alts > 0 ? " +" + alts + " alt" : ""));
    }

    const toolCount = (s.tool_lines || []).length;
    if (toolCount) {
        tail.push(toolCount + " tool" + (toolCount === 1 ? "" : "s"));
    }

    const head = parts.join(" \u00b7 ");
    const foot = tail.join(" \u00b7 ");
    if (head && foot) return head + "\n" + foot;
    return head || foot || "not set";
}

async function loadMachineOptions() {
    if (machineOptions.value.length) return;
    try {
        const res = await fetch("/api/shop/machines");
        const data = await res.json();
        if (data && data.success) {
            machineOptions.value = (data.machines || []).map((m) => ({
                ...m,
                label: m.machine_no
                    + (m.machine_name ? "  " + m.machine_name : "")
            }));
        }
    } catch (e) {
        /* the picker simply stays empty */
    }
}

function toggleShopStep(stepNo) {
    const open = !shopOpen.value[stepNo];
    shopOpen.value = { ...shopOpen.value, [stepNo]: open };
    if (!open) return;

    const s = shopSteps.value[stepNo] || {};
    const c = splitSeconds(s.cycle_seconds);
    const l = splitSeconds(s.load_unload_seconds);
    shopDraft.value = {
        ...shopDraft.value,
        [stepNo]: {
            setupMin: s.setup_minutes || 0,
            cycleMin: c.min, cycleSec: c.sec,
            loadMin: l.min, loadSec: l.sec,
            addMachine: null,
            machines: (s.machines || []).map((m) => ({ ...m })),
            addToolLine: null,
            toolLines: (s.tool_lines || []).map((l) => ({
                qty_per_piece: l.qty_per_piece,
                uom: l.uom || "",
                tools: (l.tools || []).map((t) => ({ ...t })),
                adding: false,
                addTool: null
            }))
        }
    };
    shopError.value = { ...shopError.value, [stepNo]: "" };
    loadMachineOptions();
    loadToolOptions();
}

async function loadToolOptions() {
    if (toolOptions.value.length) return;
    try {
        const res = await fetch("/api/shop/tools");
        const data = await res.json();
        if (data && data.success) toolOptions.value = data.tools || [];
    } catch (e) {
        /* the picker simply stays empty */
    }
}

/* A picked value is a tool code. A typed value is a new tool name, which
   goes into the master first so it is there next time. */
async function resolveTool(value) {
    const raw = (value || "").trim();
    if (!raw) return null;

    const known = toolOptions.value.find(
        (t) => t.tool_code === raw || t.label === raw);
    if (known) return {
        tool: known.tool_code,
        tool_name: known.tool_name,
        life_unit: known.life_unit || ""
    };

    const res = await fetch("/api/shop/tool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool_name: raw })
    });
    const data = await res.json();
    if (!data || !data.success) return null;

    if (!toolOptions.value.some((t) => t.tool_code === data.tool)) {
        toolOptions.value = [...toolOptions.value, {
            tool_code: data.tool,
            tool_name: data.tool_name,
            label: data.tool + " - " + data.tool_name
        }];
    }
    return {
        tool: data.tool,
        tool_name: data.tool_name,
        life_unit: data.life_unit || ""
    };
}

async function addToolLine(stepNo) {
    const draft = shopDraft.value[stepNo];
    const picked = await resolveTool(draft.addToolLine);
    if (!picked) return;
    draft.toolLines.push({
        qty_per_piece: 1,
        uom: "",
        tools: [picked],
        adding: false,
        addTool: null
    });
    draft.addToolLine = null;
}

async function addAlternative(stepNo, lineIndex) {
    const line = shopDraft.value[stepNo].toolLines[lineIndex];
    const picked = await resolveTool(line.addTool);
    if (!picked) return;
    if (!line.tools.some((t) => t.tool === picked.tool)) {
        line.tools.push(picked);
    }
    line.addTool = null;
    line.adding = false;
}

function removeTool(stepNo, lineIndex, toolIndex) {
    const lines = shopDraft.value[stepNo].toolLines;
    lines[lineIndex].tools.splice(toolIndex, 1);
    if (!lines[lineIndex].tools.length) lines.splice(lineIndex, 1);
}

function setMainMachine(stepNo, index) {
    const list = shopDraft.value[stepNo].machines;
    list.forEach((m, i) => { m.is_main = (i === index); });
}

function removeMachine(stepNo, index) {
    const list = shopDraft.value[stepNo].machines;
    const wasMain = list[index].is_main;
    list.splice(index, 1);
    if (wasMain && list.length) list[0].is_main = true;
}

function addMachine(stepNo) {
    const draft = shopDraft.value[stepNo];
    const name = draft.addMachine;
    if (!name) return;
    if (!draft.machines.some((m) => m.machine === name)) {
        draft.machines.push({
            machine: name,
            is_main: draft.machines.length === 0,
            cycle_seconds: 0,
            observed_cycle_seconds: 0,
            observed_runs: 0
        });
    }
    draft.addMachine = null;
}

async function loadShopTimes(itemCode) {
    shopSteps.value = {};
    shopOpen.value = {};
    shopDraft.value = {};
    shopError.value = {};
    if (!itemCode) return;
    try {
        const res = await fetch(
            "/api/shop/step_times/" + encodeURIComponent(itemCode)
        );
        const data = await res.json();
        if (!data || !data.success) return;
        const map = {};
        for (const s of data.steps || []) map[s.step_no] = s;
        shopSteps.value = map;
    } catch (e) {
        /* the links simply do not appear */
    }
}

async function saveShopStep(stepNo) {
    const code = selectedItem.value && selectedItem.value.item_code;
    if (!code) return;

    const d = shopDraft.value[stepNo] || {};
    const cycle = (Number(d.cycleMin) || 0) * 60 + (Number(d.cycleSec) || 0);
    const load = (Number(d.loadMin) || 0) * 60 + (Number(d.loadSec) || 0);

    shopSaving.value = true;
    shopError.value = { ...shopError.value, [stepNo]: "" };

    try {
        const tres = await fetch(
            "/api/shop/step_times/" + encodeURIComponent(code),
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    steps: [{
                        step_no: stepNo,
                        setup_minutes: Number(d.setupMin) || 0,
                        cycle_seconds: cycle,
                        load_unload_seconds: load
                    }]
                })
            }
        );
        const tdata = await tres.json();
        if (!tdata || !tdata.success) {
            shopError.value = {
                ...shopError.value,
                [stepNo]: (tdata && (tdata.error
                    || (tdata.errors || []).join(" "))) || "Times not saved"
            };
            return;
        }

        const mres = await fetch(
            "/api/shop/step_machines/" + encodeURIComponent(code),
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    step_no: stepNo,
                    machines: (d.machines || []).map((m) => ({
                        machine: m.machine,
                        is_main: !!m.is_main,
                        cycle_seconds: Number(m.cycle_seconds) || 0
                    }))
                })
            }
        );
        const mdata = await mres.json();
        if (!mdata || !mdata.success) {
            shopError.value = {
                ...shopError.value,
                [stepNo]: (mdata && (mdata.error
                    || (mdata.errors || []).join(" "))) || "Machines not saved"
            };
            return;
        }

        const toolRes = await fetch(
            "/api/shop/step_tools/" + encodeURIComponent(code),
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    step_no: stepNo,
                    lines: ((shopDraft.value[stepNo] || {}).toolLines || []).map((l) => ({
                        qty_per_piece: Number(l.qty_per_piece) || 0,
                        uom: l.uom || "",
                        tools: l.tools.map((t) => t.tool)
                    }))
                })
            }
        );
        const toolData = await toolRes.json();
        if (!toolData || !toolData.success) {
            shopError.value = {
                ...shopError.value,
                [stepNo]: (toolData && (toolData.error
                    || (toolData.errors || []).join(" "))) || "Tools not saved"
            };
            return;
        }

        shopSteps.value = {
            ...shopSteps.value,
            [stepNo]: {
                ...(shopSteps.value[stepNo] || {}),
                setup_minutes: Number(d.setupMin) || 0,
                cycle_seconds: cycle,
                load_unload_seconds: load,
                machines: (d.machines || []).map((m) => ({ ...m })),
                tool_lines: (d.toolLines || []).map((l) => ({
                    line_no: 0,
                    qty_per_piece: Number(l.qty_per_piece) || 0,
                    uom: l.uom || "",
                    tools: l.tools.map((t) => ({ ...t }))
                }))
            }
        };
        shopOpen.value = { ...shopOpen.value, [stepNo]: false };

        if (typeof window.showToast === "function") {
            const shopPname = (shopSteps.value[stepNo]
                && shopSteps.value[stepNo].process_name) || "";
            window.showToast(
                "Step " + stepNo
                    + (shopPname ? " - " + shopPname : "")
                    + " saved",
                "success"
            );
        }
    } catch (e) {
        shopError.value = {
            ...shopError.value, [stepNo]: "Save failed: " + e.message
        };
    } finally {
        shopSaving.value = false;
    }
}

watch(
    () => selectedItem.value && selectedItem.value.item_code,
    (code) => { loadShopTimes(code); }
);

const editOpen = ref(false);
const historyOpen = ref(false);

function openHistory() {
    if (selectedItem.value) {
        historyOpen.value = true;
    }
}

function openEditItem() {
    if (selectedItem.value) {
        editOpen.value = true;
    }
}

async function onItemSaved(result) {
    const code =
        selectedItem.value &&
        selectedItem.value.item_code;
    if (code) {
        await loadItemDetail(code);
        // The item code is unchanged, so the watcher will not reload these.
        await loadShopTimes(code);
    }
    await loadStats();
    await loadTree({ reset: true });

    const sync =
        (result && result.route_sync) || {};

    const parts = [];
    const count = (v) => (v || []).length;

    if (count(sync.synced)) {
        parts.push(count(sync.synced) + " job card(s) updated");
    }
    if (count(sync.active_preserved)) {
        parts.push(count(sync.active_preserved) + " in progress left as is");
    }
    if (count(sync.completed_preserved)) {
        parts.push(count(sync.completed_preserved) + " completed left as is");
    }
    if (count(sync.legacy_deferred)) {
        parts.push(count(sync.legacy_deferred) + " skipped");
    }

    const message =
        "Process Master saved." +
        (parts.length ? " " + parts.join(", ") + "." : "");

    if (typeof window.showToast === "function") {
        window.showToast(message, "success");
    }
}
const selectedBomNo = ref("");
const processFlow = ref([]);

const page = ref(1);
const perPage = ref(30);
const total = ref(0);

const search = ref("");

const bomLevel = ref("top");
const makeBuy = ref("");
const processStatus = ref("");
const rawMaterial = ref("");

let searchTimer = null;


const stats = ref({
    total_items: 0,
    total_assemblies: 0,
    total_processes: 0
});


/* =========================================================
   FILTER OPTIONS
========================================================= */

const bomLevelOptions = [
    {
        label: "Top Level BOM only",
        value: "top"
    },
    {
        label: "All BOM levels",
        value: "all"
    },
    {
        label: "Child BOM only",
        value: "child"
    },
    {
        label: "Raw Material level only",
        value: "raw"
    }
];


const makeBuyOptions = [
    {
        label: "All Make / Buy",
        value: ""
    },
    {
        label: "A - Make",
        value: "A"
    },
    {
        label: "I - Buy",
        value: "I"
    }
];


const processOptions = [
    {
        label: "All process status",
        value: ""
    },
    {
        label: "Has Process",
        value: "has_process"
    },
    {
        label: "No Process",
        value: "no_process"
    },
    {
        label: "Incomplete Process",
        value: "incomplete_process"
    }
];


const rawOptions = [
    {
        label: "All Raw Material",
        value: ""
    },
    {
        label: "Has Raw Material",
        value: "has_raw_material"
    },
    {
        label: "No Raw Material",
        value: "no_raw_material"
    },
    {
        label: "Multiple Raw Materials",
        value: "multiple_raw_material"
    }
];


/* =========================================================
   COMPUTED
========================================================= */

const loadedCount =
    computed(() => treeNodes.value.length);


const remainingCount =
    computed(() => {

        return Math.max(
            Number(total.value || 0) -
            loadedCount.value,
            0
        );

    });


const hasMore =
    computed(() => {

        return (
            loadedCount.value <
            Number(total.value || 0)
        );

    });


const activeFilterCount =
    computed(() => {

        return [
            makeBuy.value,
            processStatus.value,
            rawMaterial.value,
            (
                bomLevel.value !== "top"
                    ? bomLevel.value
                    : ""
            )
        ].filter(Boolean).length;

    });


const workspaceClass =
    computed(() => ({

        "pmv-workspace-split":
            Boolean(sideMode.value)

    }));


/* =========================================================
   API
========================================================= */

async function api(
    url,
    options = {}
) {

    const response =
        await fetch(
            url,
            {
                credentials:
                    "same-origin",

                ...options
            }
        );


    let data = null;


    try {

        data =
            await response.json();

    }
    catch {

        throw new Error(
            "Invalid server response."
        );

    }


    if (
        !response.ok ||
        data.success === false
    ) {

        throw new Error(
            data.error ||
            "Request failed."
        );

    }


    return data;
}


/* =========================================================
   BASIC HELPERS
========================================================= */

function text(value) {

    if (
        value === null ||
        value === undefined ||
        String(value).trim() === ""
    ) {
        return "—";
    }

    return String(value);
}


function makeLabel(value) {

    if (value === "A") {
        return "MAKE";
    }

    if (value === "I") {
        return "BUY";
    }

    return "";
}


function makeSeverity(value) {

    if (value === "A") {
        return "success";
    }

    if (value === "I") {
        return "warn";
    }

    return "secondary";
}


function itemTypeSeverity(value) {

    switch (
        String(value || "")
            .trim()
            .toUpperCase()
    ) {

        case "ASSEMBLY":
            return "info";

        case "RAW_MATERIAL":
            return "warn";

        case "PART":
            return "secondary";

        default:
            return "secondary";
    }
}


/* =========================================================
   TREE BUILDING
========================================================= */

function processNodes(
    item,
    parentKey
) {

    const processes =
        Array.isArray(item.processes)
            ? item.processes
            : [];


    if (!processes.length) {

        return [{
            key:
                `${parentKey}:process:none`,

            label:
                "No Process Routing",

            selectable: false,

            data: {
                kind: "empty-process"
            }
        }];

    }


    return processes.map(
        (process, index) => ({

            key:
                `${parentKey}:process:${index}`,

            label:
                process.process_name ||
                "Process",

            selectable: false,

            data: {
                kind: "process",

                stepNo:
                    process.step_no ||
                    index + 1,

                processName:
                    process.process_name ||
                    ""
            }

        })
    );
}


function rawNodes(
    item,
    parentKey
) {

    const raws =
        Array.isArray(item.raw_materials)
            ? item.raw_materials
            : [];


    if (!raws.length) {

        return [{
            key:
                `${parentKey}:raw:none`,

            label:
                "No Raw Material Found",

            selectable: false,

            data: {
                kind: "empty-raw"
            }
        }];

    }


    return raws.map(
        (raw, index) => {

            const itemCode =
                raw.child_code || "";

            return {

                key:
                    `${parentKey}:raw:${index}:${itemCode}`,

                label:
                    itemCode ||
                    "Raw Material",

                leaf: true,

                data: {
                    kind: "raw-item",

                    itemCode,

                    item: raw
                }

            };

        }
    );
}


function makeItemNode(
    item,
    rootKey,
    index
) {

    const itemCode =
        item.child_code || "";

    const key =
        `${rootKey}:make:${index}:${itemCode}`;


    return {

        key,

        label:
            itemCode,

        data: {
            kind: "make-item",

            itemCode,

            item
        },

        children: [

            {
                key:
                    `${key}:process-group`,

                label:
                    "PROCESS ROUTING",

                selectable: false,

                data: {
                    kind: "process-group",

                    count:
                        Array.isArray(
                            item.processes
                        )
                            ? item.processes.length
                            : 0
                },

                children:
                    processNodes(
                        item,
                        key
                    )
            },

            {
                key:
                    `${key}:raw-group`,

                label:
                    item.raw_material_title ||
                    "RAW MATERIAL",

                selectable: false,

                data: {
                    kind: "raw-group",

                    count:
                        Array.isArray(
                            item.raw_materials
                        )
                            ? item.raw_materials.length
                            : 0
                },

                children:
                    rawNodes(
                        item,
                        key
                    )
            }

        ]

    };
}


function buyItemNode(
    item,
    rootKey,
    index
) {

    const itemCode =
        item.child_code || "";


    return {

        key:
            `${rootKey}:buy:${index}:${itemCode}`,

        label:
            itemCode,

        leaf: true,

        data: {
            kind: "buy-item",

            itemCode,

            item
        }

    };
}


function buildTreeNode(
    bom,
    index
) {

    const bomNo =
        bom.bom_no ||
        "";

    const parentCode =
        bom.parent_code ||
        "";

    const rootKey =
        `bom:${bomNo || parentCode}:${index}`;


    const children = [];


    const buyItems =
        Array.isArray(bom.buy_items)
            ? bom.buy_items
            : [];


    const makeItems =
        Array.isArray(bom.make_items)
            ? bom.make_items
            : [];


    if (buyItems.length) {

        children.push({

            key:
                `${rootKey}:buy-group`,

            label:
                "BUY ITEMS",

            selectable: false,

            data: {
                kind: "buy-group",
                count: buyItems.length
            },

            children:
                buyItems.map(
                    (item, childIndex) =>
                        buyItemNode(
                            item,
                            rootKey,
                            childIndex
                        )
                )

        });

    }


    if (makeItems.length) {

        children.push({

            key:
                `${rootKey}:make-group`,

            label:
                "MAKE ITEMS",

            selectable: false,

            data: {
                kind: "make-group",
                count: makeItems.length
            },

            children:
                makeItems.map(
                    (item, childIndex) =>
                        makeItemNode(
                            item,
                            rootKey,
                            childIndex
                        )
                )

        });

    }


    return {

        key: rootKey,

        label:
            bomNo ||
            parentCode,

        data: {
            kind: "bom",

            bomNo,
            itemCode: parentCode,

            bom,

            buyCount:
                buyItems.length,

            makeCount:
                makeItems.length
        },

        children

    };
}


function buildTree(
    rows,
    offset = 0
) {

    return rows.map(
        (bom, index) =>
            buildTreeNode(
                bom,
                offset + index
            )
    );
}


/* =========================================================
   EXPANSION
========================================================= */

function recursivelyExpand(
    nodes,
    target
) {

    for (const node of nodes) {

        if (
            Array.isArray(node.children) &&
            node.children.length
        ) {

            target[node.key] = true;

            recursivelyExpand(
                node.children,
                target
            );
        }
    }
}


function expandAll() {

    const state = {};

    recursivelyExpand(
        treeNodes.value,
        state
    );

    expandedKeys.value =
        state;
}


function collapseAll() {

    expandedKeys.value = {};
}


function expandFirstBom() {

    const first =
        treeNodes.value[0];

    if (!first) {
        return;
    }


    const state = {};

    state[first.key] = true;


    for (
        const child
        of first.children || []
    ) {

        state[child.key] = true;

    }


    expandedKeys.value =
        state;
}


/* =========================================================
   STATS
========================================================= */

async function loadStats() {

    try {

        const data =
            await api(
                "/api/bom/stats"
            );


        stats.value = {
            total_items:
                Number(
                    data.total_items || 0
                ),

            total_assemblies:
                Number(
                    data.total_assemblies || 0
                ),

            total_processes:
                Number(
                    data.total_processes || 0
                )
        };

    }
    catch (error) {

        console.error(
            "Stats:",
            error
        );

    }
}


/* =========================================================
   TREE API
========================================================= */

function buildTreeUrl(
    requestedPage
) {

    const params =
        new URLSearchParams();


    params.set(
        "page",
        String(requestedPage)
    );

    params.set(
        "per_page",
        String(perPage.value)
    );

    params.set(
        "bom_level",
        bomLevel.value
    );


    if (search.value.trim()) {

        params.set(
            "q",
            search.value.trim()
        );

    }


    if (makeBuy.value) {

        params.set(
            "make_buy",
            makeBuy.value
        );

    }


    if (processStatus.value) {

        params.set(
            "process_status",
            processStatus.value
        );

    }


    if (rawMaterial.value) {

        params.set(
            "raw_material",
            rawMaterial.value
        );

    }


    return (
        "/api/bom/bom_tree_nested?" +
        params.toString()
    );
}


async function loadTree({
    append = false
} = {}) {

    loading.value = true;

    errorMessage.value = "";


    try {

        const requestedPage =
            append
                ? page.value + 1
                : 1;


        const data =
            await api(
                buildTreeUrl(
                    requestedPage
                )
            );


        const rows =
            Array.isArray(data.data)
                ? data.data
                : [];


        total.value =
            Number(
                data.total || 0
            );


        const built =
            buildTree(
                rows,
                append
                    ? treeNodes.value.length
                    : 0
            );


        if (append) {

            treeNodes.value = [
                ...treeNodes.value,
                ...built
            ];

            page.value =
                requestedPage;

        }
        else {

            treeNodes.value =
                built;

            page.value = 1;

            selectionKeys.value = {};

            selectedItem.value = null;

            sideMode.value = "";

            processFlow.value = [];

            selectedBomNo.value = "";


            /*
             * Familiar tree behavior:
             * first BOM is open when page loads.
             */
            expandFirstBom();

        }

    }
    catch (error) {

        console.error(error);

        errorMessage.value =
            error.message ||
            "Unable to load Process Master.";

        if (!append) {
            treeNodes.value = [];
            total.value = 0;
        }

    }
    finally {

        loading.value = false;

    }
}


async function loadMore() {

    if (
        loading.value ||
        !hasMore.value
    ) {
        return;
    }

    await loadTree({
        append: true
    });
}


/* =========================================================
   ITEM DETAIL
========================================================= */

async function loadItemDetail(
    itemCode
) {

    if (!itemCode) {
        return;
    }


    detailLoading.value = true;

    errorMessage.value = "";

    sideMode.value = "item";

    processFlow.value = [];

    selectedBomNo.value = "";


    try {

        const data =
            await api(
                "/api/bom/item/" +
                encodeURIComponent(
                    itemCode
                )
            );


        selectedItem.value =
            data.item ||
            null;

    }
    catch (error) {

        errorMessage.value =
            error.message;

        selectedItem.value =
            null;

    }
    finally {

        detailLoading.value =
            false;

    }
}


/* =========================================================
   TREE SELECT
========================================================= */

function onNodeSelect(node) {

    const kind =
        node?.data?.kind || "";


    if (
        kind === "bom" ||
        kind === "make-item" ||
        kind === "buy-item" ||
        kind === "raw-item"
    ) {

        loadItemDetail(
            node.data.itemCode
        );

    }
}


/* =========================================================
   PROCESS FLOW
========================================================= */

async function openProcessFlow(
    bomNo
) {

    if (!bomNo) {
        return;
    }


    flowLoading.value = true;

    sideMode.value = "flow";

    selectedBomNo.value =
        bomNo;

    selectedItem.value = null;

    selectionKeys.value = {};

    errorMessage.value = "";


    try {

        const data =
            await api(
                "/api/bom/process_flow/" +
                encodeURIComponent(
                    bomNo
                )
            );


        processFlow.value =
            Array.isArray(
                data.process_flow
            )
                ? data.process_flow
                : [];

    }
    catch (error) {

        errorMessage.value =
            error.message;

        processFlow.value = [];

    }
    finally {

        flowLoading.value =
            false;

    }
}


/* =========================================================
   PANEL
========================================================= */

function closeSidePanel() {

    sideMode.value = "";

    selectedItem.value = null;

    processFlow.value = [];

    selectedBomNo.value = "";

    selectionKeys.value = {};
}


/* =========================================================
   FILTERS
========================================================= */

function applyFilters() {

    loadTree();
}


function clearFilters() {

    bomLevel.value = "top";

    makeBuy.value = "";

    processStatus.value = "";

    rawMaterial.value = "";

    loadTree();
}


function clearSearch() {

    search.value = "";
}


/* =========================================================
   SEARCH DEBOUNCE
========================================================= */

watch(
    search,
    () => {

        window.clearTimeout(
            searchTimer
        );


        searchTimer =
            window.setTimeout(
                () => {

                    loadTree();

                },
                350
            );

    }
);


/* =========================================================
   NAVIGATION
========================================================= */


/* =========================================================
   REFRESH
========================================================= */

async function refreshPage() {

    await Promise.all([
        loadStats(),
        loadTree()
    ]);
}


/* =========================================================
   MOUNT
========================================================= */

onMounted(
    async () => {

        await Promise.all([
            loadStats(),
            loadTree()
        ]);

    }
);
</script>


<template>

    <main class="pmv-page">


        <!-- =================================================
             HEADER
        ================================================== -->

        <section class="pmv-header">

            <div class="pmv-header-main">

                <div class="pmv-breadcrumb">
                    Masters
                    <i class="pi pi-angle-right"></i>
                    Process Master
                </div>


                <div class="pmv-heading-row">

                    <h1>
                        Process Master
                    </h1>

                </div>


                <p>
                    BOM tree, item routing and
                    manufacturing master data.
                </p>

            </div>


            <div class="pmv-header-actions">

                <Button
                    label="Refresh"
                    icon="pi pi-refresh"
                    severity="secondary"
                    outlined
                    size="small"
                    @click="refreshPage"
                />

            </div>

        </section>


        <!-- =================================================
             COMPACT STATS
        ================================================== -->

        <section class="pmv-stat-strip">

            <div class="pmv-stat">

                <i class="pi pi-box"></i>

                <span>
                    Items
                </span>

                <strong>
                    {{
                        stats.total_items
                            .toLocaleString("en-IN")
                    }}
                </strong>

            </div>


            <div class="pmv-stat">

                <i class="pi pi-sitemap"></i>

                <span>
                    Top Assemblies
                </span>

                <strong>
                    {{
                        stats.total_assemblies
                            .toLocaleString("en-IN")
                    }}
                </strong>

            </div>


            <div class="pmv-stat">

                <i class="pi pi-cog"></i>

                <span>
                    Processes
                </span>

                <strong>
                    {{
                        stats.total_processes
                            .toLocaleString("en-IN")
                    }}
                </strong>

            </div>


            <div class="pmv-stat pmv-stat-bom">

                <i class="pi pi-folder"></i>

                <span>
                    Matching BOMs
                </span>

                <strong>
                    {{
                        Number(total || 0)
                            .toLocaleString("en-IN")
                    }}
                </strong>

            </div>

        </section>


        <!-- =================================================
             SEARCH + FILTERS
        ================================================== -->

        <section class="pmv-toolbar">


            <div class="pmv-search-wrap">

                <i class="pi pi-search"></i>


                <InputText
                    v-model="search"
                    placeholder="Search BOM No, item code, description..."
                    class="pmv-search"
                />


                <button
                    v-if="search"
                    type="button"
                    class="pmv-search-clear"
                    title="Clear search"
                    @click="clearSearch"
                >

                    <i class="pi pi-times"></i>

                </button>

            </div>


            <div class="pmv-tree-actions">

                <Button
                    label="Expand All"
                    icon="pi pi-angle-double-down"
                    severity="secondary"
                    text
                    size="small"
                    @click="expandAll"
                />

                <Button
                    label="Collapse All"
                    icon="pi pi-angle-double-up"
                    severity="secondary"
                    text
                    size="small"
                    @click="collapseAll"
                />

            </div>


            <div class="pmv-filter-grid">

                <Select
                    v-model="bomLevel"
                    :options="bomLevelOptions"
                    optionLabel="label"
                    optionValue="value"
                    class="pmv-filter"
                    @change="applyFilters"
                />


                <Select
                    v-model="makeBuy"
                    placeholder="All Make / Buy"
                    :options="makeBuyOptions"
                    optionLabel="label"
                    optionValue="value"
                    class="pmv-filter"
                    @change="applyFilters"
                />


                <Select
                    v-model="processStatus"
                    placeholder="All Process Status"
                    :options="processOptions"
                    optionLabel="label"
                    optionValue="value"
                    class="pmv-filter"
                    @change="applyFilters"
                />


                <Select
                    v-model="rawMaterial"
                    placeholder="All Raw Material"
                    :options="rawOptions"
                    optionLabel="label"
                    optionValue="value"
                    class="pmv-filter"
                    @change="applyFilters"
                />


                <Button
                    v-if="activeFilterCount"
                    label="Clear Filters"
                    icon="pi pi-filter-slash"
                    severity="secondary"
                    text
                    size="small"
                    @click="clearFilters"
                />

            </div>

        </section>


        <Message
            v-if="errorMessage"
            severity="error"
            :closable="false"
            class="pmv-message"
        >
            {{ errorMessage }}
        </Message>


        <!-- =================================================
             MAIN WORKSPACE
        ================================================== -->

        <section
            class="pmv-workspace"
            :class="workspaceClass"
        >


            <!-- =============================================
                 TREE
            ============================================== -->

            <section class="pmv-tree-card">


                <div class="pmv-card-header">

                    <div>

                        <h2>
                            BOM Tree
                        </h2>

                        <span>
                            Familiar Process Master
                            hierarchy with modern controls
                        </span>

                    </div>


                    <div class="pmv-loaded-count">

                        <strong>
                            {{ loadedCount }}
                        </strong>

                        <span>
                            /
                            {{ total }}
                            loaded
                        </span>

                    </div>

                </div>


                <div
                    v-if="loading && !treeNodes.length"
                    class="pmv-tree-loading"
                >

                    <Skeleton
                        v-for="n in 9"
                        :key="n"
                        height="44px"
                        class="pmv-skeleton"
                    />

                </div>


                <div
                    v-else-if="!treeNodes.length"
                    class="pmv-empty"
                >

                    <i class="pi pi-folder-open"></i>

                    <strong>
                        No BOM records found
                    </strong>

                    <span>
                        Change the search or filters.
                    </span>

                </div>


                <Tree
                    v-else
                    v-model:expandedKeys="expandedKeys"
                    v-model:selectionKeys="selectionKeys"
                    :value="treeNodes"
                    selectionMode="single"
                    class="pmv-tree"
                    @node-select="onNodeSelect"
                >

                    <!-- =====================================
                         CUSTOM TREE NODE
                    ====================================== -->

                    <template #default="{ node }">


                        <!-- BOM ROOT -->

                        <div
                            v-if="node.data?.kind === 'bom'"
                            class="pmv-node pmv-node-bom"
                        >

                            <div class="pmv-node-icon pmv-icon-bom">
                                <i class="pi pi-folder"></i>
                            </div>


                            <div class="pmv-node-copy">

                                <div class="pmv-node-title">

                                    <strong>
                                        {{
                                            node.data.bomNo ||
                                            "BOM"
                                        }}
                                    </strong>

                                    <span class="pmv-parent-code">
                                        {{
                                            node.data.itemCode
                                        }}
                                    </span>

                                </div>


                                <div class="pmv-node-description">

                                    {{
                                        text(
                                            node.data.bom
                                                ?.parent_desc
                                        )
                                    }}

                                </div>

                            </div>


                            <div class="pmv-node-summary">

                                <span class="pmv-count-pill buy">
                                    I
                                    {{ node.data.buyCount }}
                                </span>

                                <span class="pmv-count-pill make">
                                    A
                                    {{ node.data.makeCount }}
                                </span>


                                <Button
                                    v-if="node.data.bomNo"
                                    label="Process Flow"
                                    icon="pi pi-directions"
                                    severity="secondary"
                                    text
                                    size="small"
                                    class="pmv-flow-btn"
                                    @click.stop="
                                        openProcessFlow(
                                            node.data.bomNo
                                        )
                                    "
                                />

                            </div>

                        </div>


                        <!-- GROUP -->

                        <div
                            v-else-if="
                                node.data?.kind === 'buy-group' ||
                                node.data?.kind === 'make-group'
                            "
                            class="pmv-node pmv-node-group"
                            :class="{
                                'pmv-group-buy':
                                    node.data.kind === 'buy-group',

                                'pmv-group-make':
                                    node.data.kind === 'make-group'
                            }"
                        >

                            <div class="pmv-node-icon">
                                <i
                                    :class="
                                        node.data.kind === 'buy-group'
                                            ? 'pi pi-shopping-cart'
                                            : 'pi pi-wrench'
                                    "
                                ></i>
                            </div>


                            <strong>
                                {{ node.label }}
                            </strong>


                            <span class="pmv-group-count">
                                {{ node.data.count }}
                                item<span
                                    v-if="node.data.count !== 1"
                                >s</span>
                            </span>

                        </div>


                        <!-- MAKE / BUY ITEM -->

                        <div
                            v-else-if="
                                node.data?.kind === 'make-item' ||
                                node.data?.kind === 'buy-item'
                            "
                            class="pmv-node pmv-node-item"
                        >

                            <div
                                class="pmv-makebuy-box"
                                :class="
                                    node.data.item?.make_buy === 'A'
                                        ? 'make'
                                        : 'buy'
                                "
                            >
                                {{
                                    node.data.item?.make_buy ||
                                    "?"
                                }}
                            </div>


                            <div class="pmv-node-copy">

                                <div class="pmv-node-title">

                                    <strong class="pmv-item-code">
                                        {{
                                            node.data.itemCode
                                        }}
                                    </strong>


                                    <Tag
                                        v-if="
                                            node.data.item
                                                ?.child_type
                                        "
                                        :value="
                                            node.data.item
                                                .child_type
                                        "
                                        :severity="
                                            itemTypeSeverity(
                                                node.data.item
                                                    .child_type
                                            )
                                        "
                                        rounded
                                        class="pmv-small-tag"
                                    />

                                </div>


                                <div class="pmv-node-description">

                                    {{
                                        text(
                                            node.data.item
                                                ?.child_desc
                                        )
                                    }}

                                </div>


                                <div class="pmv-node-meta">

                                    <span
                                        v-if="
                                            node.data.item
                                                ?.quantity
                                        "
                                    >
                                        Qty:
                                        {{
                                            node.data.item
                                                .quantity
                                        }}
                                        {{
                                            node.data.item
                                                .uom || ""
                                        }}
                                    </span>


                                    <span
                                        v-if="
                                            node.data.item
                                                ?.child_size
                                        "
                                    >
                                        Size:
                                        {{
                                            node.data.item
                                                .child_size
                                        }}
                                    </span>


                                    <span
                                        v-if="
                                            node.data.item
                                                ?.child_material
                                        "
                                    >
                                        {{
                                            node.data.item
                                                .child_material
                                        }}
                                    </span>


                                    <span
                                        v-if="
                                            node.data.item
                                                ?.bom_no
                                        "
                                        class="pmv-child-bom"
                                    >
                                        {{
                                            node.data.item
                                                .bom_no
                                        }}
                                    </span>

                                </div>

                            </div>

                        </div>


                        <!-- PROCESS GROUP -->

                        <div
                            v-else-if="
                                node.data?.kind === 'process-group'
                            "
                            class="pmv-node pmv-node-subgroup"
                        >

                            <div class="pmv-node-icon">
                                <i class="pi pi-cog"></i>
                            </div>

                            <strong>
                                PROCESS ROUTING
                            </strong>

                            <span>
                                {{ node.data.count }}
                                step<span
                                    v-if="node.data.count !== 1"
                                >s</span>
                            </span>

                        </div>


                        <!-- PROCESS STEP -->

                        <div
                            v-else-if="
                                node.data?.kind === 'process'
                            "
                            class="pmv-node pmv-node-process"
                        >

                            <span class="pmv-step">
                                P{{ node.data.stepNo }}
                            </span>

                            <span>
                                {{
                                    node.data.processName
                                }}
                            </span>

                        </div>


                        <!-- RAW GROUP -->

                        <div
                            v-else-if="
                                node.data?.kind === 'raw-group'
                            "
                            class="pmv-node pmv-node-subgroup"
                        >

                            <div class="pmv-node-icon">
                                <i class="pi pi-box"></i>
                            </div>

                            <strong>
                                {{ node.label }}
                            </strong>

                            <span>
                                {{ node.data.count }}
                            </span>

                        </div>


                        <!-- RAW ITEM -->

                        <div
                            v-else-if="
                                node.data?.kind === 'raw-item'
                            "
                            class="pmv-node pmv-node-raw"
                        >

                            <div class="pmv-raw-icon">
                                RM
                            </div>


                            <div class="pmv-node-copy">

                                <div class="pmv-node-title">

                                    <strong class="pmv-item-code">
                                        {{
                                            node.data.itemCode
                                        }}
                                    </strong>


                                    <Tag
                                        v-if="
                                            Number(
                                                node.data.item
                                                    ?.is_alternate || 0
                                            ) === 1
                                        "
                                        value="Alternate"
                                        severity="warn"
                                        rounded
                                        class="pmv-small-tag"
                                    />

                                </div>


                                <div class="pmv-node-description">

                                    {{
                                        text(
                                            node.data.item
                                                ?.child_desc
                                        )
                                    }}

                                </div>


                                <div class="pmv-node-meta">

                                    <span
                                        v-if="
                                            node.data.item
                                                ?.child_material
                                        "
                                    >
                                        {{
                                            node.data.item
                                                .child_material
                                        }}
                                    </span>


                                    <span
                                        v-if="
                                            node.data.item
                                                ?.child_size
                                        "
                                    >
                                        {{
                                            node.data.item
                                                .child_size
                                        }}
                                    </span>


                                    <span
                                        v-if="
                                            node.data.item
                                                ?.cutting_size
                                        "
                                    >
                                        Cut:
                                        {{
                                            node.data.item
                                                .cutting_size
                                        }}
                                    </span>

                                </div>

                            </div>

                        </div>


                        <!-- EMPTY -->

                        <div
                            v-else-if="
                                node.data?.kind === 'empty-process' ||
                                node.data?.kind === 'empty-raw'
                            "
                            class="pmv-node pmv-node-empty"
                        >

                            <i class="pi pi-info-circle"></i>

                            <span>
                                {{ node.label }}
                            </span>

                        </div>


                        <span v-else>
                            {{ node.label }}
                        </span>

                    </template>

                </Tree>


                <!-- LOAD MORE -->

                <div
                    v-if="hasMore"
                    class="pmv-load-more"
                >

                    <Button
                        :label="
                            `Load more (${remainingCount} remaining)`
                        "
                        icon="pi pi-chevron-down"
                        severity="secondary"
                        outlined
                        size="small"
                        :loading="loading"
                        @click="loadMore"
                    />

                </div>

            </section>


            <!-- =============================================
                 RIGHT SIDE PANEL
            ============================================== -->

            <aside
                v-if="sideMode"
                class="pmv-side-panel"
            >


                <!-- =========================================
                     PANEL HEADER
                ========================================== -->

                <div class="pmv-side-head">

                    <div>

                        <span>
                            {{
                                sideMode === "flow"
                                    ? "Manufacturing Sequence"
                                    : "Item Detail"
                            }}
                        </span>

                        <strong>
                            {{
                                sideMode === "flow"
                                    ? selectedBomNo
                                    : selectedItem
                                        ?.item_code || "Loading..."
                            }}
                        </strong>

                    </div>


                    <Button
                        icon="pi pi-times"
                        severity="secondary"
                        text
                        rounded
                        aria-label="Close"
                        @click="closeSidePanel"
                    />

                </div>


                <!-- =========================================
                     ITEM DETAIL
                ========================================== -->

                <div
                    v-if="sideMode === 'item'"
                    class="pmv-side-content"
                >


                    <div
                        v-if="detailLoading"
                        class="pmv-panel-loading"
                    >

                        <ProgressSpinner
                            style="
                                width: 34px;
                                height: 34px
                            "
                        />

                        <span>
                            Loading item...
                        </span>

                    </div>


                    <template
                        v-else-if="selectedItem"
                    >

                        <div class="pmv-detail-top">

                            <div>

                                <h2>
                                    {{
                                        selectedItem
                                            .item_code
                                    }}
                                </h2>

                                <p>
                                    {{
                                        text(
                                            selectedItem
                                                .item_description
                                        )
                                    }}
                                </p>

                            </div>


                            <div class="pmv-detail-tags">

                                <Tag
                                    :value="
                                        text(
                                            selectedItem
                                                .item_type
                                        )
                                    "
                                    :severity="
                                        itemTypeSeverity(
                                            selectedItem
                                                .item_type
                                        )
                                    "
                                    rounded
                                />

                                <Tag
                                    v-if="
                                        selectedItem
                                            .make_default
                                    "
                                    :value="
                                        makeLabel(
                                            selectedItem
                                                .make_default
                                        )
                                    "
                                    :severity="
                                        makeSeverity(
                                            selectedItem
                                                .make_default
                                        )
                                    "
                                    rounded
                                />

                            </div>

                        </div>


                        <div
                            class="pmv-detail-actions"
                            style="margin: 12px 0 4px"
                        >
                            <Button
                                label="Edit Item / Process"
                                icon="pi pi-pencil"
                                size="small"
                                @click="openEditItem"
                            />

                            <Button
                                label="History"
                                icon="pi pi-history"
                                size="small"
                                severity="secondary"
                                outlined
                                style="margin-left: 8px"
                                @click="openHistory"
                            />
                        </div>

                        <div class="pmv-info-grid">

                            <div>
                                <span>Part Name</span>
                                <strong>
                                    {{
                                        text(
                                            selectedItem
                                                .part_name
                                        )
                                    }}
                                </strong>
                            </div>


                            <div>
                                <span>Size</span>
                                <strong>
                                    {{
                                        text(
                                            selectedItem
                                                .size
                                        )
                                    }}
                                </strong>
                            </div>


                            <div>
                                <span>Material</span>
                                <strong>
                                    {{
                                        text(
                                            selectedItem
                                                .material
                                        )
                                    }}
                                </strong>
                            </div>


                            <div>
                                <span>Children</span>
                                <strong>
                                    {{
                                        selectedItem
                                            .child_count || 0
                                    }}
                                </strong>
                            </div>

                        </div>


                        <!-- ROUTING -->

                        <section class="pmv-detail-section">

                            <div class="pmv-detail-section-head">

                                <strong>
                                    <i class="pi pi-cog"></i>
                                    Process Routing
                                </strong>

                                <span>
                                    {{
                                        selectedItem
                                            .processes?.length || 0
                                    }}
                                    steps
                                </span>

                            </div>


                            <div
                                v-if="selectedItem.processes?.length"
                                class="pmv-detail-processes"
                            >
                                <div
                                    v-for="process in selectedItem.processes"
                                    :key="process.step_no + ':' + process.process_name"
                                    class="pmv-detail-process-wrap"
                                >
                                    <details class="pmv-step-collapse">
                                        <summary class="pmv-detail-process">
                                            <span>{{ process.step_no }}</span>
                                            <strong>{{ process.process_name }}</strong>
                                            <small>{{ mainMachine(process.step_no) }}</small>
                                            <i class="pi pi-chevron-down pmv-step-chevron"></i>
                                        </summary>

                                        <div
                                            v-if="stepDetails(process.step_no).length"
                                            class="pmv-info-grid pmv-step-grid"
                                        >
                                            <div
                                                v-for="[label, value] in stepDetails(process.step_no)"
                                                :key="label"
                                            >
                                                <span>{{ label }}</span>
                                                <strong>{{ value }}</strong>
                                            </div>
                                        </div>
                                        <div v-else class="pmv-detail-empty">
                                            No operation details.
                                        </div>
                                    </details>

                                    <div
                                        v-if="isShopStep(process.step_no)"
                                        class="pmv-shop-bar"
                                    >
                                        <span class="pmv-shop-summary">
                                            {{ shopSummary(process.step_no) }}
                                        </span>
                                        <button
                                            type="button"
                                            class="pmv-shop-toggle"
                                            @click="toggleShopStep(process.step_no)"
                                        >
                                            <i
                                                :class="shopOpen[process.step_no]
                                                    ? 'pi pi-chevron-up'
                                                    : 'pi pi-chevron-down'"
                                            ></i>
                                            {{ shopOpen[process.step_no] ? "Close" : "Shop times" }}
                                        </button>
                                    </div>

                                    <div
                                        v-if="isShopStep(process.step_no) && shopOpen[process.step_no]"
                                        class="pmv-shop-panel"
                                    >
                                        <div class="pmv-shop-trow">
                                            <span class="pmv-shop-tlabel">Setup, first piece only</span>
                                            <span class="pmv-shop-time">
                                                <input type="number" min="0" step="1"
                                                    v-model.number="shopDraft[process.step_no].setupMin" />
                                                <span class="pmv-shop-unit">min</span>
                                            </span>
                                        </div>

                                        <div class="pmv-shop-trow">
                                            <span class="pmv-shop-tlabel">Cycle, one piece</span>
                                            <span class="pmv-shop-time">
                                                <input type="number" min="0"
                                                    v-model.number="shopDraft[process.step_no].cycleMin" />
                                                <span class="pmv-shop-unit">m</span>
                                                <input type="number" min="0" max="59"
                                                    v-model.number="shopDraft[process.step_no].cycleSec" />
                                                <span class="pmv-shop-unit">s</span>
                                            </span>
                                        </div>

                                        <div class="pmv-shop-trow">
                                            <span class="pmv-shop-tlabel">Load / unload</span>
                                            <span class="pmv-shop-time">
                                                <input type="number" min="0"
                                                    v-model.number="shopDraft[process.step_no].loadMin" />
                                                <span class="pmv-shop-unit">m</span>
                                                <input type="number" min="0" max="59"
                                                    v-model.number="shopDraft[process.step_no].loadSec" />
                                                <span class="pmv-shop-unit">s</span>
                                            </span>
                                        </div>

                                        <div class="pmv-shop-trow is-last">
                                            <span class="pmv-shop-tlabel">OEE average</span>
                                            <span class="pmv-shop-tref">
                                                <template v-if="shopSteps[process.step_no].observed_runs">
                                                    {{ fmtSeconds(shopSteps[process.step_no]
                                                        .observed_cycle_seconds) }}
                                                    <em>· {{ shopSteps[process.step_no].observed_runs }}
                                                        run{{ shopSteps[process.step_no].observed_runs === 1
                                                            ? "" : "s" }}</em>
                                                </template>
                                                <em v-else>no runs recorded</em>
                                            </span>
                                        </div>

                                        <div class="pmv-shop-msec">
                                            <div class="pmv-shop-mhead">Machines</div>

                                            <div
                                                v-for="(m, mi) in shopDraft[process.step_no].machines"
                                                :key="m.machine + ':' + mi"
                                                class="pmv-shop-mrow"
                                                :class="{ 'is-main': m.is_main }"
                                            >
                                                <button
                                                    type="button"
                                                    class="pmv-shop-mname"
                                                    :title="m.is_main
                                                        ? 'Main machine'
                                                        : 'Make this the main machine'"
                                                    @click="setMainMachine(process.step_no, mi)"
                                                >{{ m.machine }}</button>

                                                <span
                                                    v-if="m.machine_name"
                                                    class="pmv-shop-mmodel"
                                                >{{ m.machine_name }}</span>

                                                <span class="pmv-shop-mref">
                                                    {{ m.is_main ? "main" : "alt" }}
                                                    <template v-if="m.observed_runs">
                                                        · {{ fmtSeconds(m.observed_cycle_seconds) }}
                                                        over {{ m.observed_runs }}
                                                        run{{ m.observed_runs === 1 ? "" : "s" }}
                                                    </template>
                                                </span>

                                                <input
                                                    type="number" min="0" placeholder="std"
                                                    class="pmv-shop-mcycle"
                                                    v-model.number="m.cycle_seconds"
                                                    title="Cycle on this machine. Blank uses the standard."
                                                />
                                                <span class="pmv-shop-unit">s</span>

                                                <button
                                                    type="button"
                                                    class="pmv-shop-mdel"
                                                    title="Remove this machine"
                                                    @click="removeMachine(process.step_no, mi)"
                                                ><i class="pi pi-times"></i></button>
                                            </div>

                                            <div
                                                v-if="!shopDraft[process.step_no].machines.length"
                                                class="pmv-shop-mempty"
                                            >No machine recorded for this step yet.</div>

                                            <div class="pmv-shop-madd">
                                                <Select
                                                    v-model="shopDraft[process.step_no].addMachine"
                                                    :options="machineOptions"
                                                    optionLabel="label"
                                                    optionValue="machine_no"
                                                    placeholder="Add a machine..."
                                                    filter
                                                    class="pmv-shop-mselect"
                                                />
                                                <button
                                                    type="button"
                                                    class="pmv-shop-cancel"
                                                    :disabled="!shopDraft[process.step_no].addMachine"
                                                    @click="addMachine(process.step_no)"
                                                >Add</button>
                                            </div>
                                        </div>

                                        <div class="pmv-shop-tsec">
                                            <div class="pmv-shop-mhead">
                                                Tools
                                                <small>one line per tool; "or" means any one will do</small>
                                            </div>

                                            <div
                                                v-for="(line, li) in shopDraft[process.step_no].toolLines"
                                                :key="'tl' + li"
                                                class="pmv-shop-tline"
                                            >
                                                <div
                                                    v-for="(t, ti) in line.tools"
                                                    :key="t.tool + ':' + ti"
                                                    class="pmv-shop-trow2"
                                                >
                                                    <template v-if="ti === 0">
                                                        <input
                                                            type="number" min="0" step="any"
                                                            class="pmv-shop-tqty"
                                                            v-model.number="shopDraft[process.step_no].toolLines[li].qty_per_piece"
                                                            title="Tool life consumed to make one piece"
                                                        />
                                                        <span class="pmv-shop-unit">x</span>
                                                    </template>
                                                    <span v-else class="pmv-shop-tor">or</span>

                                                    <span class="pmv-shop-tname">{{ t.tool_name || t.tool }}</span>

                                                    <span
                                                        v-if="ti === 0"
                                                        class="pmv-shop-tuom"
                                                        title="Life unit, from the tool master"
                                                    >{{ (line.tools[0] && line.tools[0].life_unit) || "-" }}</span>

                                                    <button
                                                        type="button"
                                                        class="pmv-shop-mdel"
                                                        title="Remove this tool"
                                                        @click="removeTool(process.step_no, li, ti)"
                                                    ><i class="pi pi-times"></i></button>
                                                </div>

                                                <div class="pmv-shop-talt">
                                                    <template v-if="line.adding">
                                                        <Select
                                                            v-model="line.addTool"
                                                            :options="toolOptions"
                                                            optionLabel="label"
                                                            optionValue="tool_code"
                                                            placeholder="Pick a tool..."
                                                            filter
                                                            editable
                                                            class="pmv-shop-tselect"
                                                        />
                                                        <button
                                                            type="button"
                                                            class="pmv-shop-cancel"
                                                            :disabled="!line.addTool || shopSaving"
                                                            @click="addAlternative(process.step_no, li)"
                                                        >Add</button>
                                                        <button
                                                            type="button"
                                                            class="pmv-shop-linkbtn"
                                                            @click="line.adding = false"
                                                        >Cancel</button>
                                                    </template>
                                                    <button
                                                        v-else
                                                        type="button"
                                                        class="pmv-shop-linkbtn"
                                                        @click="line.adding = true"
                                                    >+ alternative</button>
                                                </div>
                                            </div>

                                            <div
                                                v-if="!shopDraft[process.step_no].toolLines.length"
                                                class="pmv-shop-mempty"
                                            >No tools recorded for this step yet.</div>

                                            <div class="pmv-shop-madd">
                                                <Select
                                                    v-model="shopDraft[process.step_no].addToolLine"
                                                    :options="toolOptions"
                                                    optionLabel="label"
                                                    optionValue="tool_code"
                                                    placeholder="Add a tool line, or type a new tool..."
                                                    filter
                                                    editable
                                                    class="pmv-shop-tselect"
                                                />
                                                <button
                                                    type="button"
                                                    class="pmv-shop-cancel"
                                                    :disabled="!shopDraft[process.step_no].addToolLine || shopSaving"
                                                    @click="addToolLine(process.step_no)"
                                                >Add</button>
                                            </div>
                                        </div>

                                        <div class="pmv-shop-actions">
                                            <small v-if="shopError[process.step_no]" class="pmv-shop-error">
                                                {{ shopError[process.step_no] }}
                                            </small>
                                            <button
                                                type="button"
                                                class="pmv-shop-cancel"
                                                @click="toggleShopStep(process.step_no)"
                                            >Cancel</button>
                                            <button
                                                type="button"
                                                class="pmv-shop-save"
                                                :disabled="shopSaving"
                                                @click="saveShopStep(process.step_no)"
                                            >{{ shopSaving ? "Saving..." : "Save" }}</button>
                                        </div>
                                    </div>

                                </div>
                            </div>


                            <div
                                v-else
                                class="pmv-detail-empty"
                            >
                                No process routing configured.
                            </div>

                        </section>


                        <!-- MATERIALS -->

                        <section
                            v-if="selectedItem.materials?.length"
                            class="pmv-detail-section"
                        >
                            <div class="pmv-detail-section-head">
                                <strong>
                                    <i class="pi pi-box"></i>
                                    Materials
                                </strong>
                                <span>{{ selectedItem.materials.length }} items</span>
                            </div>

                            <div
                                v-for="(material, index) in selectedItem.materials"
                                :key="index + ':' + material.child_code"
                                class="pmv-material"
                            >
                                <strong>{{ material.child_code }}</strong>
                                <span>{{ material.quantity }} {{ material.uom }}</span>
                                <small v-if="material.alternates.length">
                                    Alternate: {{ material.alternates.join(", ") }}
                                </small>
                            </div>
                        </section>


                        <!-- USED IN -->

                        <section class="pmv-detail-section">

                            <div class="pmv-detail-section-head">

                                <strong>
                                    <i class="pi pi-sitemap"></i>
                                    Used In
                                </strong>

                                <span>
                                    {{
                                        selectedItem
                                            .parents?.length || 0
                                    }}
                                    parents
                                </span>

                            </div>


                            <div
                                v-if="
                                    selectedItem
                                        .parents?.length
                                "
                                class="pmv-parent-list"
                            >

                                <button
                                    v-for="
                                        parent in
                                        selectedItem.parents
                                    "
                                    :key="
                                        parent.item_code
                                    "
                                    type="button"
                                    class="pmv-parent-row"
                                    @click="
                                        loadItemDetail(
                                            parent.item_code
                                        )
                                    "
                                >

                                    <div>

                                        <strong>
                                            {{
                                                parent
                                                    .item_code
                                            }}
                                        </strong>

                                        <span>
                                            {{
                                                text(
                                                    parent
                                                        .item_description
                                                )
                                            }}
                                        </span>

                                    </div>


                                    <i class="pi pi-angle-right"></i>

                                </button>

                            </div>


                            <div
                                v-else
                                class="pmv-detail-empty"
                            >
                                No parent links found.
                            </div>

                        </section>


                        <div class="pmv-pilot-note">

                            <i class="pi pi-info-circle"></i>

                            <span>
                                Tree browsing is now
                                Vue-native. Editing remains
                                read-only in this pilot until
                                the UX is approved.
                            </span>

                        </div>

                    </template>

                </div>


                <!-- =========================================
                     PROCESS FLOW
                ========================================== -->

                <div
                    v-else-if="sideMode === 'flow'"
                    class="pmv-side-content"
                >


                    <div
                        v-if="flowLoading"
                        class="pmv-panel-loading"
                    >

                        <ProgressSpinner
                            style="
                                width: 34px;
                                height: 34px
                            "
                        />

                        <span>
                            Building process flow...
                        </span>

                    </div>


                    <template v-else>

                        <div class="pmv-flow-intro">

                            <i class="pi pi-directions"></i>

                            <div>

                                <strong>
                                    Bottom-up manufacturing flow
                                </strong>

                                <span>
                                    Deepest Make item processes
                                    appear before upper-level
                                    processes.
                                </span>

                            </div>

                        </div>


                        <div
                            v-if="processFlow.length"
                            class="pmv-flow-list"
                        >

                            <div
                                v-for="
                                    row in processFlow
                                "
                                :key="
                                    row.process_sequence +
                                    ':' +
                                    row.item_code +
                                    ':' +
                                    row.step_no
                                "
                                class="pmv-flow-row"
                            >

                                <div class="pmv-flow-seq">
                                    {{
                                        row.process_sequence
                                    }}
                                </div>


                                <div class="pmv-flow-copy">

                                    <div class="pmv-flow-item">

                                        <strong>
                                            {{
                                                row.item_code
                                            }}
                                        </strong>

                                        <span>
                                            Level
                                            {{
                                                row.level_no
                                            }}
                                        </span>

                                    </div>


                                    <div class="pmv-flow-process">

                                        <span>
                                            P{{ row.step_no }}
                                        </span>

                                        <strong>
                                            {{
                                                row.process_name
                                            }}
                                        </strong>

                                    </div>


                                    <small
                                        v-if="
                                            row.item_description
                                        "
                                    >
                                        {{
                                            row.item_description
                                        }}
                                    </small>

                                </div>

                            </div>

                        </div>


                        <div
                            v-else
                            class="pmv-detail-empty"
                        >
                            No manufacturing process sequence
                            was found for this BOM.
                        </div>

                    </template>

                </div>

            </aside>

        </section>

    </main>

    <EditItemDialog
        v-model:visible="editOpen"
        :item="selectedItem"
        @saved="onItemSaved"
    />

    <ChangeLogDialog
        v-model:visible="historyOpen"
        :item-code="selectedItem ? selectedItem.item_code : ''"
    />
</template>

<style scoped>

/* CNC / VMC shop planning. All colours come from the tokens on
   .pmv-page so the dark theme works. Type matches the detail column. */

.pmv-detail-process-wrap { display: block; min-width: 0; }
.pmv-step-collapse > summary { cursor: pointer; list-style: none; }
.pmv-step-collapse > summary::-webkit-details-marker { display: none; }
.pmv-step-chevron { margin-left: auto; transition: transform 0.15s; }
.pmv-step-collapse[open] .pmv-step-chevron { transform: rotate(180deg); }
.pmv-step-grid { margin: 8px 0; }
.pmv-material { display: flex; flex-wrap: wrap; gap: 8px; padding: 6px 0; font-size: 13px; }
.pmv-material small { flex-basis: 100%; }

.pmv-shop-bar {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    margin: 3px 0 5px;
    padding: 0 7px 0 35px;
}

.pmv-shop-summary {
    font-size: 10px;
    font-weight: 500;
    color: var(--pmv-muted);
    font-variant-numeric: tabular-nums;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
}

.pmv-shop-toggle {
    flex: 0 0 auto;
    border: 0;
    background: none;
    padding: 0;
    font-family: inherit;
    font-size: 10px;
    font-weight: 600;
    line-height: 1.4;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--pmv-blue);
    white-space: nowrap;
}
.pmv-shop-toggle:hover { text-decoration: underline; }
.pmv-shop-toggle i { font-size: 9px; }

.pmv-shop-panel {
    box-sizing: border-box;
    width: 100%;
    margin: 0 0 9px;
    padding: 10px 12px;
    border: 1px solid var(--pmv-border);
    border-radius: 6px;
    background: var(--pmv-surface);
}

.pmv-shop-trow {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 6px 0;
    border-bottom: 1px solid var(--pmv-border);
}
.pmv-shop-trow.is-last { border-bottom: 0; }

.pmv-shop-tlabel {
    font-size: 11px;
    font-weight: 500;
    color: var(--pmv-text-2);
}

.pmv-shop-tref {
    font-size: 11px;
    font-weight: 600;
    color: var(--pmv-text);
    font-variant-numeric: tabular-nums;
}
.pmv-shop-tref em {
    font-style: normal;
    font-weight: 500;
    color: var(--pmv-muted);
}

.pmv-shop-time { display: flex; align-items: center; gap: 5px; }

.pmv-shop-time input, .pmv-shop-mcycle {
    box-sizing: border-box;
    padding: 4px 7px;
    border: 1px solid var(--pmv-border-strong);
    border-radius: 5px;
    background: var(--pmv-surface);
    color: var(--pmv-text);
    font-family: inherit;
    font-size: 12px;
    font-weight: 500;
    text-align: right;
    font-variant-numeric: tabular-nums;
}
.pmv-shop-time input { width: 50px; }
.pmv-shop-mcycle { width: 58px; font-size: 11px; }

.pmv-shop-time input:focus, .pmv-shop-mcycle:focus {
    outline: 0;
    border-color: var(--pmv-blue);
    box-shadow: 0 0 0 2px var(--pmv-blue-soft);
}
.pmv-shop-time input::-webkit-outer-spin-button,
.pmv-shop-time input::-webkit-inner-spin-button,
.pmv-shop-mcycle::-webkit-outer-spin-button,
.pmv-shop-mcycle::-webkit-inner-spin-button {
    -webkit-appearance: none;
    margin: 0;
}
.pmv-shop-time input[type="number"],
.pmv-shop-mcycle[type="number"] {
    -moz-appearance: textfield;
    appearance: textfield;
}

.pmv-shop-unit {
    font-size: 10px;
    font-weight: 600;
    color: var(--pmv-muted);
    width: 8px;
}

.pmv-shop-msec {
    margin-top: 9px;
    padding-top: 9px;
    border-top: 1px solid var(--pmv-border);
}

.pmv-shop-mhead {
    font-size: 10px;
    font-weight: 600;
    letter-spacing: .03em;
    text-transform: uppercase;
    color: var(--pmv-text-2);
    margin-bottom: 6px;
}

.pmv-shop-mrow {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 6px;
    border-radius: 5px;
}
.pmv-shop-mrow + .pmv-shop-mrow { margin-top: 2px; }
.pmv-shop-mrow:hover { background: var(--pmv-surface-hover); }
.pmv-shop-mrow.is-main { background: var(--pmv-green-soft); }

.pmv-shop-mname {
    flex: 0 0 auto;
    min-width: 56px;
    text-align: left;
    border: 0;
    background: none;
    padding: 0;
    font-family: inherit;
    font-size: 11px;
    font-weight: 600;
    color: var(--pmv-text);
    cursor: pointer;
}
.pmv-shop-mrow.is-main .pmv-shop-mname { color: var(--pmv-green); }
.pmv-shop-mname:hover { text-decoration: underline; }

.pmv-shop-mref {
    flex: 1 1 auto;
    min-width: 0;
    font-size: 10px;
    font-weight: 500;
    color: var(--pmv-muted);
    font-variant-numeric: tabular-nums;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.pmv-shop-mrow.is-main .pmv-shop-mref { color: var(--pmv-green); }

.pmv-shop-mdel {
    flex: 0 0 auto;
    border: 0;
    background: none;
    color: var(--pmv-muted);
    cursor: pointer;
    padding: 2px 3px;
    font-size: 10px;
    line-height: 1;
}
.pmv-shop-mdel:hover { color: var(--pmv-orange); }

.pmv-shop-mempty {
    font-size: 10.5px;
    font-weight: 500;
    color: var(--pmv-muted);
    padding: 4px 6px;
}

.pmv-shop-madd {
    display: flex;
    align-items: center;
    gap: 7px;
    margin-top: 8px;
}
.pmv-shop-madd .pmv-shop-mselect { flex: 1 1 auto; min-width: 0; }
.pmv-shop-madd .pmv-shop-mselect .p-select-label { font-size: 11px; }
.pmv-shop-madd .pmv-shop-cancel:disabled { opacity: .5; cursor: default; }

.pmv-shop-actions {
    display: flex;
    align-items: center;
    gap: 7px;
    justify-content: flex-end;
    margin-top: 10px;
    padding-top: 9px;
    border-top: 1px solid var(--pmv-border);
}

.pmv-shop-error {
    color: var(--pmv-orange);
    background: var(--pmv-orange-soft);
    border-radius: 4px;
    padding: 3px 7px;
    font-size: 10px;
    font-weight: 500;
    margin-right: auto;
    line-height: 1.4;
}

.pmv-shop-cancel {
    background: var(--pmv-surface);
    color: var(--pmv-text-2);
    border: 1px solid var(--pmv-border-strong);
    border-radius: 5px;
    padding: 5px 12px;
    font-family: inherit;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
}
.pmv-shop-cancel:hover { background: var(--pmv-surface-hover); }

.pmv-shop-save {
    background: var(--pmv-green);
    color: #fff;
    border: 1px solid var(--pmv-green);
    border-radius: 5px;
    padding: 5px 15px;
    font-family: inherit;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
}
.pmv-shop-save:hover { filter: brightness(1.08); }
.pmv-shop-save:disabled { opacity: .6; cursor: default; }

/* tools */
.pmv-shop-tsec {
    margin-top: 9px;
    padding-top: 9px;
    border-top: 1px solid var(--pmv-border);
}

.pmv-shop-tline {
    border: 1px solid var(--pmv-border);
    border-radius: 5px;
    padding: 5px 7px;
    margin-bottom: 5px;
}

.pmv-shop-trow2 {
    display: flex;
    align-items: center;
    gap: 6px;
}
.pmv-shop-trow2 + .pmv-shop-trow2 { margin-top: 3px; }

.pmv-shop-tqty {
    box-sizing: border-box;
    width: 44px;
    padding: 4px 6px;
    border: 1px solid var(--pmv-border-strong);
    border-radius: 4px;
    background: var(--pmv-surface);
    color: var(--pmv-text);
    font-family: inherit;
    font-size: 11px;
    font-weight: 500;
    text-align: right;
    font-variant-numeric: tabular-nums;
}
.pmv-shop-tqty:focus {
    outline: 0;
    border-color: var(--pmv-blue);
    box-shadow: 0 0 0 2px var(--pmv-blue-soft);
}
.pmv-shop-tqty::-webkit-outer-spin-button,
.pmv-shop-tqty::-webkit-inner-spin-button {
    -webkit-appearance: none;
    margin: 0;
}
.pmv-shop-tqty[type="number"] {
    -moz-appearance: textfield;
    appearance: textfield;
}

.pmv-shop-tor {
    width: 50px;
    flex: 0 0 50px;
    text-align: right;
    font-size: 10px;
    font-weight: 500;
    font-style: italic;
    color: var(--pmv-muted);
}

.pmv-shop-tname {
    flex: 1 1 auto;
    min-width: 0;
    font-size: 11px;
    font-weight: 500;
    color: var(--pmv-text);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.pmv-shop-tuom {
    box-sizing: border-box;
    width: 54px;
    padding: 4px 6px;
    border: 1px solid var(--pmv-border-strong);
    border-radius: 4px;
    background: var(--pmv-surface);
    color: var(--pmv-text);
    font-family: inherit;
    font-size: 10.5px;
    font-weight: 500;
}
.pmv-shop-tuom:focus {
    outline: 0;
    border-color: var(--pmv-blue);
    box-shadow: 0 0 0 2px var(--pmv-blue-soft);
}

.pmv-shop-talt {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 5px;
    padding-left: 50px;
}

.pmv-shop-linkbtn {
    border: 0;
    background: none;
    padding: 0;
    font-family: inherit;
    font-size: 10px;
    font-weight: 600;
    color: var(--pmv-blue);
    cursor: pointer;
}
.pmv-shop-linkbtn:hover { text-decoration: underline; }

.pmv-shop-tselect { flex: 1 1 auto; min-width: 0; }
.pmv-shop-tselect .p-select-label,
.pmv-shop-tselect input { font-size: 11px; }

.pmv-shop-mmodel {
    flex: 0 1 auto;
    min-width: 0;
    font-size: 10px;
    font-weight: 500;
    color: var(--pmv-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 160px;
}

.pmv-shop-summary {
    white-space: pre-line;
    overflow: visible;
    text-overflow: clip;
    line-height: 1.45;
}

.pmv-shop-mrow {
    flex-wrap: wrap;
    align-items: center;
}

.pmv-shop-mref {
    flex: 1 0 100%;
    order: 10;
    padding-top: 1px;
}

.pmv-shop-mmodel {
    flex: 1 1 auto;
    max-width: none;
}

.pmv-shop-tuom {
    flex: 0 0 auto;
    width: auto;
    border: 0;
    background: none;
    padding: 4px 2px;
    color: var(--pmv-muted);
    white-space: nowrap;
}

.pmv-shop-trow2 {
    flex-wrap: nowrap;
}

.pmv-shop-trow2 .pmv-shop-tname {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.pmv-shop-trow2 .pmv-shop-mdel {
    flex: 0 0 auto;
    font-size: 11px;
    line-height: 1;
    padding: 2px 3px;
}
</style>
