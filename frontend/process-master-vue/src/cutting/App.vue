<template>
    <div class="cutv-page">

        <div v-if="message" :class="['cutv-msg', messageKind]">
            {{ message }}
        </div>

        <div class="cutv-card">
            <div class="cutv-head">
                <span class="cutv-title">Job cards ready for cutting</span>
                <span class="cutv-head-right">
                    <span v-if="selectedCount" class="cutv-sel">
                        {{ selectedCount }} selected
                    </span>
                </span>
            </div>

            <NMTGStandardTable
                :columns="jobColumns"
                :rows="jobRows"
                row-key="source_row"
                :client-side="true"
                :loading="loadingJobs"
                :row-class="jobRowClass"
                preference-key="cutting-jobs"
            >
                <template #toolbar>
                    <select v-model="material" class="cutv-filter"
                        @change="loadJobs">
                        <option value="">All materials</option>
                        <option v-for="m in materials" :key="m" :value="m">
                            {{ m }}
                        </option>
                    </select>
                    <label class="cutv-check">
                        <input type="checkbox" v-model="showDone"
                            @change="loadJobs" />
                        show finished
                    </label>
                </template>

                <template #cell-pick="{ row }">
                    <input type="checkbox" :disabled="row.left <= 0"
                        :checked="!!picked[row.source_row]"
                        @change="togglePick(row, $event)" />
                </template>

                <template #cell-give="{ row }">
                    <span v-if="row.left <= 0" class="cutv-muted">done</span>
                    <input v-else type="number" class="cutv-qty"
                        :min="1" :max="row.left"
                        :value="giveFor(row)"
                        @input="setGive(row, $event)" />
                </template>

                <template #cell-source="{ row }">
                    <span :class="['cutv-src',
                        row.source === 'Work Order' ? 'wo' : 'up']">
                        {{ row.source }}
                    </span>
                </template>

                <template #cell-left="{ row }">
                    <b>{{ row.left }}</b>
                </template>

                <template #cell-given="{ row }">
                    <span :class="{ 'cutv-muted': !row.given }">
                        {{ row.given }}
                    </span>
                </template>
            </NMTGStandardTable>

            <div class="cutv-foot">
                <button type="button" class="cutv-btn primary"
                    :disabled="!selectedCount || busy"
                    @click="createBatch">
                    Create new batch
                </button>
                <span class="cutv-or">or add to</span>
                <select v-model="targetBatch" class="cutv-filter">
                    <option v-if="!openBatches.length" value="">
                        No open batch
                    </option>
                    <option v-for="b in openBatches" :key="b.name"
                        :value="b.name">
                        {{ b.label }}
                    </option>
                </select>
                <button type="button" class="cutv-btn"
                    :disabled="!selectedCount || !targetBatch || busy"
                    @click="addToBatch">
                    Add
                </button>
            </div>
        </div>

        <div class="cutv-card">
            <div class="cutv-tabs">
                <button type="button"
                    v-for="t in tabs" :key="t.key"
                    :class="['cutv-tab', { on: tab === t.key }]"
                    @click="tab = t.key">
                    {{ t.label }}
                    <span class="cutv-badge">{{ t.count }}</span>
                </button>
            </div>

            <NMTGStandardTable v-if="tab === 'batches'"
                :columns="batchColumns"
                :rows="batches"
                row-key="name"
                :client-side="true"
                :loading="loadingBatches"
                preference-key="cutting-batches"
            >
                <template #cell-status="{ row }">
                    <span :class="['cutv-pill', pillClass(row.status)]">
                        {{ row.status }}
                    </span>
                </template>
                <template #cell-actions="{ row }">
                    <button type="button" class="cutv-btn small"
                        @click="printBatch(row.name)">Print</button>
                </template>
            </NMTGStandardTable>

            <NMTGStandardTable v-else
                :columns="lineColumns"
                :rows="allLines"
                row-key="key"
                :client-side="true"
                :loading="loadingLines"
                preference-key="cutting-lines"
            />
        </div>
    </div>
</template>

<script setup>
import { computed, ref, onMounted } from "vue";
import NMTGStandardTable from "../shared/NMTGStandardTable.vue";

const jobRows = ref([]);
const materials = ref([]);
const batches = ref([]);
const allLines = ref([]);
const picked = ref({});
const gives = ref({});
const material = ref("");
const showDone = ref(false);
const targetBatch = ref("");
const tab = ref("batches");
const loadingJobs = ref(false);
const loadingBatches = ref(false);
const loadingLines = ref(false);
const busy = ref(false);
const message = ref("");
const messageKind = ref("ok");

function col(key, label, extra) {
    return Object.assign({
        key: key, label: label, visible: true, hideable: true,
        resizable: true, sortable: true, filterable: false
    }, extra || {});
}

const jobColumns = computed(() => [
    col("pick", "", { width: 42, sortable: false, hideable: false,
                      resizable: false }),
    col("source", "Source", { width: 108, filterable: true }),
    col("job_card_no", "Job card", { width: 120, filterable: true }),
    col("item_code", "Item code", { width: 140, filterable: true }),
    col("part", "Part", { width: 120, filterable: true }),
    col("material", "Material", { width: 240, filterable: true }),
    col("cut_size", "Cut size", { width: 100, filterable: true }),
    col("qty", "Qty", { width: 70, align: "right" }),
    col("given", "Given", { width: 70, align: "right" }),
    col("left", "Left", { width: 70, align: "right" }),
    col("give", "Give now", { width: 92, sortable: false, align: "right" })
]);

const batchColumns = computed(() => [
    col("label", "Batch", { width: 220, filterable: true }),
    col("material", "Material", { width: 220, filterable: true }),
    col("cut_sizes", "Cut sizes", { width: 140 }),
    col("job_cards", "Job cards", { width: 90, align: "right" }),
    col("qty_given", "Qty given", { width: 95, align: "right" }),
    col("creation", "Created", { width: 140 }),
    col("created_by_user", "By", { width: 150 }),
    col("status", "Status", { width: 100, filterable: true }),
    col("actions", "", { width: 80, sortable: false, hideable: false })
]);

const lineColumns = computed(() => [
    col("batch_label", "Batch", { width: 200, filterable: true }),
    col("job_card_no", "Job card", { width: 120, filterable: true }),
    col("item_code", "Item code", { width: 140, filterable: true }),
    col("part", "Part", { width: 120 }),
    col("material", "Material", { width: 240, filterable: true }),
    col("cut_size", "Cut size", { width: 100 }),
    col("qty", "Qty given", { width: 90, align: "right" })
]);

const openBatches = computed(
    () => batches.value.filter((b) => b.status === "Open"));

const selectedCount = computed(
    () => Object.keys(picked.value).filter(
        (k) => picked.value[k]).length);

const tabs = computed(() => [
    { key: "batches", label: "Batches", count: batches.value.length },
    { key: "lines", label: "Lines", count: allLines.value.length }
]);

function say(kind, text) {
    messageKind.value = kind;
    message.value = text;
    if (text) {
        window.setTimeout(() => { message.value = ""; }, 6000);
    }
}

function jobRowClass(row) {
    return row.left <= 0 ? "cutv-done" : "";
}

function pillClass(status) {
    if (status === "Printed") return "printed";
    if (status === "Cancelled") return "cancelled";
    return "open";
}

function giveFor(row) {
    const v = gives.value[row.source_row];
    return v === undefined ? row.left : v;
}

function setGive(row, event) {
    gives.value = Object.assign({}, gives.value, {
        [row.source_row]: Number(event.target.value) || 0
    });
}

function togglePick(row, event) {
    picked.value = Object.assign({}, picked.value, {
        [row.source_row]: event.target.checked
    });
}

function selectedLines() {
    return jobRows.value
        .filter((r) => picked.value[r.source_row] && r.left > 0)
        .map((r) => ({ source_row: r.source_row, qty: giveFor(r) }));
}

function get(url) {
    return fetch(url).then((r) => r.json());
}

function post(url, body) {
    return fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body || {})
    }).then((r) => r.json());
}

function loadJobs() {
    loadingJobs.value = true;
    const q = "?material=" + encodeURIComponent(material.value || "")
        + "&show_done=" + (showDone.value ? 1 : 0);
    return get("/api/cutting/job_cards" + q)
        .then((d) => {
            if (d && d.success) {
                jobRows.value = d.rows || [];
                materials.value = d.materials || [];
                picked.value = {};
                gives.value = {};
            } else {
                say("err", "Could not load the job cards.");
            }
        })
        .catch((e) => say("err", "Failed: " + e.message))
        .finally(() => { loadingJobs.value = false; });
}

function loadBatches() {
    loadingBatches.value = true;
    loadingLines.value = true;
    return get("/api/cutting/batches")
        .then((d) => {
            if (!d || !d.success) return;
            batches.value = d.batches || [];
            if (!targetBatch.value && openBatches.value.length) {
                targetBatch.value = openBatches.value[0].name;
            }
            return Promise.all(batches.value.map(
                (b) => get("/api/cutting/batch/"
                    + encodeURIComponent(b.name))
                    .then((x) => (x && x.success)
                        ? (x.lines || []).map((l, i) => Object.assign(
                            {}, l, { batch_label: b.label,
                                     key: b.name + ":" + i }))
                        : [])
            )).then((groups) => {
                allLines.value = [].concat.apply([], groups);
            });
        })
        .catch(() => {})
        .finally(() => {
            loadingBatches.value = false;
            loadingLines.value = false;
        });
}

function after(d, good) {
    busy.value = false;
    if (!d || !d.success) {
        say("err", (d && (d.error || (d.errors || []).join("  ")))
            || "Nothing was saved.");
        return;
    }
    say("ok", good(d));
    loadJobs();
    loadBatches();
}

function createBatch() {
    const lines = selectedLines();
    if (!lines.length) { say("err", "Tick at least one job card."); return; }
    busy.value = true;
    post("/api/cutting/batch", { lines: lines })
        .then((d) => after(d, (x) => "Batch " + x.label
            + " created with " + x.lines + " job card(s)."));
}

function addToBatch() {
    const lines = selectedLines();
    if (!targetBatch.value) { say("err", "No open batch."); return; }
    if (!lines.length) { say("err", "Tick at least one job card."); return; }
    busy.value = true;
    post("/api/cutting/batch/" + encodeURIComponent(targetBatch.value)
         + "/add", { lines: lines })
        .then((d) => after(d, (x) => x.added
            + " job card(s) added to " + x.label + "."));
}

function esc(v) {
    return String(v === null || v === undefined ? "" : v)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;")
        .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function dmy(v) {
    if (v instanceof Date) {
        return String(v.getDate()).padStart(2, "0") + "-"
            + String(v.getMonth() + 1).padStart(2, "0") + "-"
            + v.getFullYear();
    }
    const s = String(v || "");
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[3] + "-" + m[2] + "-" + m[1] : s;
}

function printBatch(name) {
    get("/api/cutting/batch/" + encodeURIComponent(name)).then((d) => {
        if (!d || !d.success) { say("err", "Could not open it."); return; }
        const b = d.batch;
        const lines = (d.lines || []).slice().sort((x, y) => {
            const m = String(x.material || "")
                .localeCompare(String(y.material || ""));
            if (m !== 0) return m;
            return String(x.job_card_no || "")
                .localeCompare(String(y.job_card_no || ""));
        });
        const planned = esc(dmy(b.created));
        const rows = lines.map((l, i) =>
            "<tr>"
            + '<td class="center strong">' + (i + 1) + "</td>"
            + '<td class="jc-cell">' + esc(l.job_card_no || "-") + "</td>"
            + '<td class="center">' + planned + "</td>"
            + '<td class="center">&nbsp;</td>'
            + '<td class="material-cell">' + esc(l.material || "-") + "</td>"
            + '<td class="cut-size-cell center">' + esc(l.cut_size || "-")
            + "</td>"
            + '<td class="qty-cell center">' + (l.qty || 0) + "</td>"
            + '<td class="col-part">' + esc(l.part || "-") + "</td>"
            + "<td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td>"
            + "</tr>").join("");
        const w = window.open("", "_blank");
        if (!w) { say("err", "Allow pop-ups to print."); return; }
        w.document.write('<!doctype html><html><head><meta charset="utf-8">'
            + "<title>Cutting Plan - " + esc(b.label) + "</title>"
            + '<link rel="stylesheet" href="https://fonts.googleapis.com/'
            + 'css2?family=IBM+Plex+Sans:wght@400;500;600;700&display=swap">'
            + '<link rel="stylesheet" href="/assets/mes/jms/css/'
            + 'cutting_plan_print.css">'
            + '</head><body><div class="print-sheet">'
            + '<header class="document-header"><div class="brand-section">'
            + '<img class="nmtg-logo" src="/assets/mes/jms/img/nmtg_logo.svg"'
            + ' alt="NMTG">'
            + '<div class="company-copy"><div class="company-name">'
            + "NMTG Mechtrans Techniques Pvt. Ltd."
            + "</div></div></div>"
            + '<div class="document-title"><h1>RAW MATERIAL CUTTING PLAN</h1>'
            + '<div style="margin-top:6px;font-size:11px;font-weight:600;'
            + 'color:#222">Date: ' + dmy(new Date()) + "</div>"
            + '<div style="margin-top:2px;font-size:11px;color:#444">Batch: '
            + esc(b.label) + " &nbsp;|&nbsp; Total pieces: "
            + b.total_qty + "</div></div></header>"
            + '<section class="table-section">'
            + '<table class="cutting-plan-table"><thead><tr>'
            + '<th class="col-sr">Sr.</th>'
            + '<th class="col-jc">Job Card No.</th>'
            + '<th class="col-date">PLANNED DATE</th>'
            + '<th class="col-date">ACTUAL DATE</th>'
            + '<th class="col-material">Material Specs</th>'
            + '<th class="col-cut">Cut Size</th>'
            + '<th class="col-qty">Qty</th>'
            + '<th class="col-part">Part</th>'
            + '<th class="col-model">Model &amp; Size</th>'
            + '<th class="col-so">SO No.</th>'
            + '<th class="col-remarks">Remarks</th>'
            + "</tr></thead><tbody>" + rows + "</tbody><tfoot><tr>"
            + '<td colspan="6" class="total-label">BATCH TOTAL</td>'
            + '<td class="total-qty">' + b.total_qty + "</td>"
            + '<td colspan="4"></td></tr></tfoot></table></section>'
            + '<section class="signature-section">'
            + '<div class="signature-box"><div class="signature-space"></div>'
            + '<div class="signature-line"></div><strong>Prepared By</strong>'
            + "</div>"
            + '<div class="signature-box"><div class="signature-space"></div>'
            + '<div class="signature-line"></div>'
            + "<strong>Cutting Operator</strong></div>"
            + '<div class="signature-box"><div class="signature-space"></div>'
            + '<div class="signature-line"></div><strong>Checked By</strong>'
            + "</div></section></div></body></html>");
        w.document.close();
        let fired = false;
        const go = () => {
            if (fired) return;
            fired = true;
            w.focus();
            w.print();
        };
        w.onload = go;
        setTimeout(go, 1500);
        post("/api/cutting/batch/" + encodeURIComponent(name) + "/print", {})
            .then(() => loadBatches());
    });
}

onMounted(() => {
    loadJobs();
    loadBatches();
});
</script>
