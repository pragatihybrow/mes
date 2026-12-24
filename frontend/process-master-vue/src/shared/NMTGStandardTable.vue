<!-- NMTG_STANDARD_TABLE_V1 -->
<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount } from "vue";
import {
    filterRows, sortRows, paginateRows, filterOptions
} from "./useNMTGTable.js";
import Select from "primevue/select";
import Button from "primevue/button";
import {
    PAGE_SIZES,
    useNMTGTable
} from "./useNMTGTable.js";

const props = defineProps({
    clientSide: { type: Boolean, default: false },
    // NMTG_DATA_VIEW_TABLE_V1
    externalToolbar: { type: Boolean, default: false },
    busy: { type: Boolean, default: false },
    pageSizeOptions: {
        type: Array,
        default: () => PAGE_SIZES
    },
    // NMTG_WIP_MATRIX_NATIVE_V1
    cellStyleFor: { type: Function, default: null },
    cellClassFor: { type: Function, default: null },
    preferenceKey: { type: String, default: "" },
    columnControls: { type: Boolean, default: true },
    columns: { type: Array, required: true },
    mobileColumns: { type: Array, default: null },
    rows: { type: Array, default: () => [] },
    rowKey: { type: [String, Function], required: true },
    showTableInfo: { type: Boolean, default: false },
    title: { type: String, default: "" },
    total: { type: Number, default: undefined },
    page: { type: Number, default: 1 },
    pageSize: { type: Number, default: 25 },
    pagination: { type: Boolean, default: true },
    loading: { type: Boolean, default: false },
    error: { type: String, default: "" },
    sort: { type: Object, default: null },
    activeFilters: { type: Array, default: () => [] },
    rowClass: { type: Function, default: null }
});


// NMTG_SHARED_MOBILE_PROFILE_V1

const mobileViewport = ref(
    typeof window !== "undefined" &&
    window.innerWidth <= 768
);

const compactMobile = computed(() =>
    mobileViewport.value &&
    Array.isArray(props.mobileColumns) &&
    props.mobileColumns.length > 0
);

const effectiveColumnControls = computed(() =>
    props.columnControls && !compactMobile.value
);

function syncMobileViewport() {
    mobileViewport.value = window.innerWidth <= 768;
}

onMounted(() => {
    syncMobileViewport();
    window.addEventListener("resize", syncMobileViewport);
});

onBeforeUnmount(() => {
    window.removeEventListener("resize", syncMobileViewport);
});

const emit = defineEmits([
    "sort", "filter", "page-change",
    "page-size-change", "row-click"
]);

const {
    pageInfo, cellValue, recordKey, sortIcon
} = useNMTGTable();

// NMTG_COLUMN_LAYOUT_V1

const columnOrder = ref([]);
const columnWidths = ref({});
const columnVisibility = ref({});
const columnMenu = ref(null);
const dragFrom = ref(null);
const dragOver = ref(null);

let resizeState = null;

// NMTG_COLUMN_PREFERENCES_V1

function preferenceStorageKey() {
    const key = props.preferenceKey.trim();

    return key
        ? "NMTG_STANDARD_TABLE_V1:" + key
        : null;
}

function loadColumnPreferences() {
    columnOrder.value = [];
    columnWidths.value = {};
    columnVisibility.value = {};

    const key = preferenceStorageKey();

    if (!key || typeof window === "undefined") return;

    try {
        const raw = window.localStorage.getItem(key);

        if (!raw) return;

        const saved = JSON.parse(raw);

        if (!saved || typeof saved !== "object") return;

        if (Array.isArray(saved.order)) {
            columnOrder.value = [
                ...new Set(
                    saved.order.filter(k => typeof k === "string")
                )
            ];
        }

        columnWidths.value = Object.fromEntries(
            Object.entries(saved.widths || {}).filter(
                ([key, width]) =>
                    Number.isFinite(width) &&
                    width >= 48 && width <= 1600
            )
        );

        columnVisibility.value = Object.fromEntries(
            Object.entries(saved.visibility || {}).filter(
                ([key, value]) => typeof value === "boolean"
            )
        );

    } catch (error) {
        console.warn("NMTG table preferences unavailable:", error);
    }
}

function saveColumnPreferences() {
    const key = preferenceStorageKey();

    if (!key || typeof window === "undefined") return;

    try {
        window.localStorage.setItem(key, JSON.stringify({
            order: columnOrder.value,
            widths: columnWidths.value,
            visibility: columnVisibility.value
        }));
    } catch (error) {
        console.warn("NMTG table preferences not saved:", error);
    }
}

watch(
    () => props.preferenceKey,
    loadColumnPreferences,
    { immediate: true, flush: "sync" }
);

watch(
    [columnOrder, columnWidths, columnVisibility],
    saveColumnPreferences,
    { deep: true, flush: "post" }
);

// NMTG_HORIZONTAL_NAV_V1

const pinnedRightKey = computed(() =>
    props.columns.find(c => c.pinRight === true)?.key
);

function isPinnedRight(column) {
    return !compactMobile.value && column.key === pinnedRightKey.value;
}

// NMTG_UNALLOCATED_SHARED_TABLE_V1

function isPinnedLeft(column) {
    return !compactMobile.value &&
        column.pinLeft === true &&
        !isPinnedRight(column);
}

function leftPinStyle(column, header = false) {
    if (!isPinnedLeft(column)) return null;

    let left = 0;

    for (const c of visibleColumns.value) {
        if (c.key === column.key) break;

        if (isPinnedLeft(c))
            left += Number(c.width) || 140;
    }

    return {
        position: "sticky",
        left: left + "px",
        zIndex: header ? 7 : 4
    };
}

const orderedColumns = computed(() => {

    if (compactMobile.value) {
        return props.mobileColumns.map(c => ({
            ...c,
            visible: c.visible !== false,
            width: c.width ?? 140,
            resizable: false
        }));
    }

    const order = [
        ...columnOrder.value,
        ...props.columns.map(c => c.key)
    ];

    return [...props.columns]
        .sort((a, b) => {
            const leftPinned = Number(isPinnedLeft(b)) -
                Number(isPinnedLeft(a));

            if (leftPinned) return leftPinned;

            const pinned = Number(isPinnedRight(a)) -
                Number(isPinnedRight(b));

            return pinned ||
                order.indexOf(a.key) - order.indexOf(b.key);
        })
        .map(c => ({
            ...c,
            width: columnWidths.value[c.key] ?? c.width ?? 140,
            visible: c.hideable === false
                ? true
                : (props.externalToolbar
                    ? c.visible !== false
                    : (columnVisibility.value[c.key] ??
                        (c.visible !== false)))
        }));
});

const visibleColumns = computed(() =>
    orderedColumns.value.filter(c => c.visible)
);

function toggleColumn(column, checked) {
    if (column.hideable === false) return;

    if (!checked && visibleColumns.value.length <= 1)
        return;

    columnVisibility.value = {
        ...columnVisibility.value,
        [column.key]: checked
    };
}

function openColumns(event) {
    const rect = event.currentTarget.getBoundingClientRect();

    columnMenu.value = {
        left: Math.max(8, Math.min(
            rect.right - 320, window.innerWidth - 328
        )),
        top: Math.max(8, Math.min(
            rect.bottom + 4, window.innerHeight - 380
        ))
    };
}

function resetColumnLayout() {
    columnOrder.value = [];
    columnWidths.value = {};
}

function startColumnResize(event, column) {
    if (event.button !== 0) return;

    const th = event.currentTarget.closest("th");

    resizeState = {
        key: column.key,
        x: event.clientX,
        width: th.getBoundingClientRect().width
    };

    event.currentTarget.setPointerCapture(event.pointerId);
}

function moveColumnResize(event) {
    if (!resizeState) return;

    const width = Math.round(
        resizeState.width + event.clientX - resizeState.x
    );

    columnWidths.value = {
        ...columnWidths.value,
        [resizeState.key]: Math.max(48, Math.min(1600, width))
    };
}

function stopColumnResize() {
    resizeState = null;
}

function startColumnDrag(event, column) {
    if (!effectiveColumnControls.value || resizeState || isPinnedRight(column)) {
        event.preventDefault();
        return;
    }

    dragFrom.value = column.key;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(column.key));
}

function overColumn(event, column) {
    if (isPinnedRight(column)) {
        dragOver.value = null;
        return;
    }
    if (dragFrom.value === null ||
        dragFrom.value === column.key) return;

    event.preventDefault();

    const rect = event.currentTarget.getBoundingClientRect();

    dragOver.value = {
        key: column.key,
        side: event.clientX < rect.left + rect.width / 2
            ? "left" : "right"
    };
}

function dropColumn(event, column) {
    if (isPinnedRight(column)) {
        endColumnDrag();
        return;
    }
    event.preventDefault();

    if (dragFrom.value === null ||
        dragFrom.value === column.key) {
        endColumnDrag();
        return;
    }

    const order = orderedColumns.value
        .map(c => c.key)
        .filter(key => key !== dragFrom.value);

    const index = order.indexOf(column.key);
    const after = dragOver.value?.side === "right";

    order.splice(index + (after ? 1 : 0), 0, dragFrom.value);

    columnOrder.value = order;
    endColumnDrag();
}

function endColumnDrag() {
    dragFrom.value = null;
    dragOver.value = null;
}


const scrollEl = ref(null);
const canScrollLeft = ref(false);
const canScrollRight = ref(false);

let scrollObserver = null;

function syncScroll() {
    const el = scrollEl.value;

    if (!el) return;

    canScrollLeft.value = el.scrollLeft > 2;

    canScrollRight.value =
        el.scrollWidth - el.clientWidth - el.scrollLeft > 2;
}

function scrollHorizontally(direction) {
    const el = scrollEl.value;

    if (!el) return;

    el.scrollBy({
        left: direction * Math.max(240, el.clientWidth * 0.6),
        behavior: "smooth"
    });
}

onMounted(() => {
    syncScroll();

    if (typeof ResizeObserver !== "undefined" && scrollEl.value) {
        scrollObserver = new ResizeObserver(syncScroll);

        scrollObserver.observe(scrollEl.value);

        const table = scrollEl.value.querySelector("table");

        if (table) scrollObserver.observe(table);
    }

    window.addEventListener("resize", syncScroll);
});

onBeforeUnmount(() => {
    scrollObserver?.disconnect();
    window.removeEventListener("resize", syncScroll);
});

watch(visibleColumns, syncScroll, { flush: "post" });

const totalRecords = computed(() =>
    props.total ?? props.rows.length
);

const info = computed(() => pageInfo(
    totalRecords.value,
    props.page,
    props.pageSize,
    props.rows.length
));

// NMTG_CLIENT_CONTROLS_V1

const search = ref("");
const filters = ref({});
const localSort = ref(null);
const localPage = ref(1);
const localSize = ref(props.pageSize);

const popup = ref(null);
const draft = ref([]);
const valueSearch = ref("");

const processed = computed(() =>
    paginateRows(
        sortRows(
            filterRows(
                props.rows, props.columns,
                search.value, filters.value
            ),
            props.columns, localSort.value
        ),
        localPage.value, localSize.value
    )
);

const displayRows = computed(() =>
    props.clientSide ? processed.value.rows : props.rows
);

const displayTotal = computed(() =>
    props.clientSide ? processed.value.total : totalRecords.value
);

const displayPage = computed(() =>
    props.clientSide ? processed.value.page : props.page
);

const displaySize = computed(() =>
    props.clientSide ? localSize.value : props.pageSize
);

const displayInfo = computed(() =>
    pageInfo(
        displayTotal.value, displayPage.value,
        displaySize.value, displayRows.value.length
    )
);

const displaySort = computed(() =>
    props.clientSide ? localSort.value : props.sort
);

const displayFilters = computed(() =>
    props.clientSide ? Object.keys(filters.value) : props.activeFilters
);

const options = computed(() =>
    popup.value
        ? filterOptions(
            props.rows, props.columns, popup.value.column,
            search.value, filters.value
        )
        : []
);

const shownOptions = computed(() =>
    options.value.filter(v =>
        v.toLowerCase().includes(valueSearch.value.toLowerCase())
    )
);

function changeSort(column, direction) {
    if (!props.clientSide) return emit("sort", column);

    localSort.value = {
        key: column.key,
        direction: direction ||
            (localSort.value?.key === column.key &&
             localSort.value.direction === "asc" ? "desc" : "asc")
    };

    localPage.value = 1;
    popup.value = null;
}

function openFilter(event, column) {
    if (!props.clientSide) return emit("filter", event, column);

    const rect = event.currentTarget.getBoundingClientRect();

    popup.value = {
        column,
        left: Math.max(8, Math.min(
            rect.left - 150, window.innerWidth - 348
        )),
        top: Math.max(8, Math.min(
            rect.bottom + 4, window.innerHeight - 450
        ))
    };

    draft.value = [...(filters.value[column.key] || [])];
    valueSearch.value = "";
}

function applyFilter(clear = false) {
    const next = { ...filters.value };
    const key = popup.value.column.key;

    if (clear || !draft.value.length) delete next[key];
    else next[key] = [...draft.value];

    filters.value = next;
    localPage.value = 1;
    popup.value = null;
}

function changePage(page) {
    if (props.clientSide) localPage.value = page;
    else emit("page-change", page);
}

function changeSize(size) {
    if (props.clientSide) {
        localSize.value = size;
        localPage.value = 1;
    } else emit("page-size-change", size);
}

defineExpose({
    resetColumnLayout,
    getVisibleColumns: () => visibleColumns.value
});
</script>

<template>
    <section class="erp-grid-scope nmtg-standard-table"
        :class="{ 'nmtg-mobile-compact': compactMobile }">

    <!-- NMTG_OEE_VISUAL_MATCH_V1 -->

    <div v-if="!externalToolbar && (clientSide || effectiveColumnControls || $slots.toolbar)"
        class="nmtg-oee-toolbar">

        <div v-if="clientSide" class="nmtg-oee-search">
            <i class="pi pi-search" />

            <input v-model="search"
                placeholder="Search records..."
                @input="localPage = 1; popup = null" />

            <button v-if="search"
                type="button"
                aria-label="Clear search"
                class="nmtg-oee-clear"
                @click="search = ''; localPage = 1">
                <i class="pi pi-times" />
            </button>
        </div>

        <div class="nmtg-oee-toolbar-actions">

            <button v-if="clientSide && displayFilters.length"
                type="button"
                class="nmtg-column-reset"
                @click="filters = {}; localPage = 1">
                Clear filters
            </button>

            <slot name="toolbar" />

            <Button v-if="effectiveColumnControls"
                icon="pi pi-table"
                label="Columns"
                severity="secondary"
                outlined
                size="small"
                @click="openColumns"
            />

        </div>
    </div>

    <section class="erp-grid-card">
        <div v-if="showTableInfo && title" class="erp-grid-info">
            <div>
                <strong>{{ title }}</strong>
                <span>{{ displayTotal.toLocaleString("en-IN") }} records</span>
            </div>
            <span>{{ visibleColumns.length }} columns visible</span>
        </div>


<div class="nmtg-scroll-frame">

<div ref="scrollEl"
    class="erp-grid-scroll"
    @scroll.passive="syncScroll">
            <table class="erp-grid">
                <thead>
                    <tr>
                        <th v-for="c in visibleColumns" :data-key="c.key"
    :draggable="effectiveColumnControls && !isPinnedRight(c)"
    :class="{
        'nmtg-pinned-left': isPinnedLeft(c),
        'nmtg-pinned-right': isPinnedRight(c),
        'nmtg-drop-left': dragOver?.key === c.key &&
            dragOver.side === 'left',
        'nmtg-drop-right': dragOver?.key === c.key &&
            dragOver.side === 'right'
    }"
    @dragstart="startColumnDrag($event, c)"
    @dragover="overColumn($event, c)"
    @drop="dropColumn($event, c)"
    @dragend="endColumnDrag"
                            :key="c.key"
                            :style="{
                                width: (c.width || 140) + 'px',
                                minWidth: (c.width || 140) + 'px',
                                ...(leftPinStyle(c, true) || {})
                            }">
                            <div class="erp-grid-th">
                                <button v-if="c.sortable"
                                    type="button"
                                    class="erp-grid-sort"
                                    @click="changeSort(c)">
                                    <span>{{ c.label }}</span>
                                    <i :class="sortIcon(c, displaySort)" />
                                </button>

                                <span v-else style="flex:1">
        <slot :name="'header-' + c.key" :column="c">
            <slot name="header-default" :column="c">
                {{ c.label }}
            </slot>
        </slot>
    </span>

                                <button v-if="c.filterable"
                                    type="button"
                                    class="erp-grid-filter"
                                    :class="{ active: displayFilters.includes(c.key) }"
                                    title="Filter column"
                                    @click.stop="openFilter($event, c)">
                                    <i class="pi pi-filter" />
                                </button>
                            </div>
                            <span v-if="effectiveColumnControls && c.resizable !== false"
        class="nmtg-column-resize"
        @pointerdown.stop.prevent="startColumnResize($event, c)"
        @pointermove="moveColumnResize"
        @pointerup="stopColumnResize"
        @pointercancel="stopColumnResize"
        @lostpointercapture="stopColumnResize"
        @dragstart.stop.prevent>
    </span>
</th>
                    </tr>
                </thead>

                <tbody>
                    <tr v-if="loading || error || !displayRows.length">
                        <td :colspan="Math.max(1, visibleColumns.length)"
                            class="nmtg-empty">
                            {{ loading ? "Loading..." :
                                error || "No records found" }}
                        </td>
                    </tr>

                    <template v-else>
                        <tr v-for="row in displayRows"
                            :key="recordKey(row, rowKey)"
                            :class="rowClass ? rowClass(row) : ''"
                            @click="emit('row-click', row)">

                            <td v-for="c in visibleColumns" :data-key="c.key"
                                :key="c.key"
                                :class="[
        c.cellClass,
        cellClassFor ? cellClassFor(row, c) : null,
        {
        'nmtg-pinned-right': isPinnedRight(c),
        'nmtg-pinned-left': isPinnedLeft(c)
    }
    ]"
                                :style="[
        { textAlign: c.align || 'center' },
        cellStyleFor ? cellStyleFor(row, c) : null,
        leftPinStyle(c)
    ]">

                                <slot :name="'cell-' + c.key"
                                    :row="row"
                                    :column="c"
                                    :value="cellValue(row, c)">
                                    <slot name="cell-default"
        :row="row"
        :column="c"
        :value="cellValue(row, c)">
        <span class="erp-grid-ellipsis">
            {{ cellValue(row, c) }}
        </span>
    </slot>
                                </slot>

                            </td>
                        </tr>
                    </template>
                </tbody>

                <slot name="summary" />
            </table>
        </div>

    <button v-if="canScrollLeft"
        type="button"
        class="nmtg-scroll-arrow nmtg-scroll-left"
        aria-label="Scroll table left"
        @click="scrollHorizontally(-1)">
        <i class="pi pi-angle-left" />
    </button>

    <button v-if="canScrollRight"
        type="button"
        class="nmtg-scroll-arrow nmtg-scroll-right"
        aria-label="Scroll table right"
        @click="scrollHorizontally(1)">
        <i class="pi pi-angle-right" />
    </button>

</div>


        <footer v-if="pagination" class="nmtg-pagination">
            <div>
                Showing <strong>{{ displayInfo.first }}</strong>
                -
                <strong>{{ displayInfo.last }}</strong>
                of <strong>{{ displayTotal.toLocaleString("en-IN") }}</strong>
            </div>

            <div class="nmtg-page-actions">
                <span>Rows</span>

                <Select
                    :modelValue="displaySize"
                    :options="pageSizeOptions"
                    :disabled="busy"
                    class="nmtg-page-size"
                    @update:modelValue="changeSize($event)"
                />

                <Button
                    icon="pi pi-angle-left"
                    severity="secondary"
                    outlined
                    size="small"
                    :disabled="busy || displayPage <= 1"
                    @click="changePage(displayPage - 1)"
                />

                <span class="nmtg-page-label">
                    Page <strong>{{ displayPage }}</strong>
                    of <strong>{{ displayInfo.pages }}</strong>
                </span>

                <Button
                    icon="pi pi-angle-right"
                    severity="secondary"
                    outlined
                    size="small"
                    :disabled="busy || displayPage >= displayInfo.pages"
                    @click="changePage(displayPage + 1)"
                />
            </div>
        </footer>
</section>
    
<div v-if="columnMenu"
    class="nmtg-filter-backdrop"
    @click.self="columnMenu = null">

    <div class="nmtg-filter-popup nmtg-column-popup"
        :style="{
            top: columnMenu.top + 'px',
            left: columnMenu.left + 'px'
        }">

        <header class="nmtg-filter-head">
            <div>
                <strong>Columns</strong>
                <small>Show or hide</small>
            </div>

            <button type="button"
                aria-label="Close columns"
                @click="columnMenu = null">
                <i class="pi pi-times" />
            </button>
        </header>

        <button type="button"
            class="nmtg-column-reset"
            @click="resetColumnLayout">
            Reset column order and width
        </button>

        <div class="nmtg-filter-values">
            <label v-for="c in orderedColumns" :key="c.key">
                <input type="checkbox"
                    :checked="c.visible"
                    :disabled="c.hideable === false ||
                        (c.visible && visibleColumns.length === 1)"
                    @change="toggleColumn(c, $event.target.checked)" />
                <span>{{ c.label }}</span>
            </label>
        </div>
    </div>
</div>

<div v-if="popup"
    class="nmtg-filter-backdrop"
    @click.self="popup = null"
    @keydown.esc="popup = null">

    <div class="nmtg-filter-popup"
        :style="{
            top: popup.top + 'px',
            left: popup.left + 'px'
        }">

        <header class="nmtg-filter-head">
            <div>
                <strong>{{ popup.column.label }}</strong>
                <small>Filter values</small>
            </div>
            <button type="button" @click="popup = null">
                <i class="pi pi-times" />
            </button>
        </header>

        <!-- NMTG_SORT_HEADER_ONLY_V1 -->

        <input v-model="valueSearch"
            class="nmtg-value-search"
            placeholder="Search values..." />

        <div class="nmtg-filter-buttons">
            <button @click="draft = [...shownOptions]">
                Select All
            </button>
            <button @click="draft = []">
                Deselect All
            </button>
        </div>

        <div class="nmtg-filter-values">
            <label v-for="value in shownOptions" :key="value">
                <input type="checkbox"
                    v-model="draft" :value="value" />
                <span>{{ value || "(Blanks)" }}</span>
            </label>
        </div>

        <div class="nmtg-filter-footer">
            <Button label="Clear" severity="secondary"
                outlined size="small" @click="applyFilter(true)" />
            <Button label="Apply"
                size="small" @click="applyFilter()" />
        </div>
    </div>
</div>

</section>
</template>
<style scoped>
.nmtg-search-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--dvv-border);
}
.nmtg-search-bar input,
.nmtg-value-search {
    box-sizing: border-box;
    height: 38px;
    border: 1px solid var(--dvv-border-strong);
    border-radius: 5px;
    padding: 6px 10px;
    background: var(--dvv-input-bg);
    color: var(--dvv-text);
    font: inherit;
}
.nmtg-search-bar input { width: min(340px, 65%); }
.nmtg-filter-backdrop {
    position: fixed;
    inset: 0;
    z-index: 10020;
}
.nmtg-filter-popup {
    position: fixed;
    width: min(340px, calc(100vw - 16px));
    max-height: calc(100vh - 24px);
    overflow: auto;
    background: var(--dvv-surface);
    border: 1px solid var(--dvv-border-strong);
    border-radius: 8px;
    box-shadow: 0 12px 34px rgba(0,0,0,.16);
    color: var(--dvv-text);
}
.nmtg-filter-head,
.nmtg-filter-footer,
.nmtg-filter-buttons {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 10px;
}
.nmtg-filter-head {
    border-bottom: 1px solid var(--dvv-border);
}
.nmtg-filter-head strong { font-size: 16px; }
.nmtg-filter-head small {
    display: block;
    font-size: 13.5px;
    color: var(--dvv-muted);
}
.nmtg-filter-buttons button,
.nmtg-filter-head button,
.nmtg-search-bar button {
    border: 1px solid var(--dvv-border);
    border-radius: 4px;
    background: var(--dvv-surface);
    color: var(--dvv-text-2);
    font-family: inherit;
    font-size: 14.5px;
    padding: 6px 10px;
    cursor: pointer;
}
.nmtg-value-search {
    width: calc(100% - 20px);
    margin: 6px 10px;
    font-size: 15.5px;
}
.nmtg-filter-values {
    max-height: 240px;
    overflow: auto;
    border-block: 1px solid var(--dvv-border);
    padding: 4px 6px;
}
.nmtg-filter-values label {
    display: flex;
    align-items: center;
    gap: 7px;
    min-height: 34px;
    padding: 3px 6px;
    font-size: 15.5px;
    cursor: pointer;
}
.nmtg-filter-values label:hover {
    background: var(--dvv-surface-hover);
}
.nmtg-filter-values span {
    overflow-wrap: anywhere;
}

.nmtg-column-button {
    border: 1px solid var(--dvv-border);
    border-radius: 5px;
    background: var(--dvv-surface);
    color: var(--dvv-text-2);
    padding: 7px 12px;
    font: inherit;
    cursor: pointer;
}

.nmtg-column-popup {
    width: min(320px, calc(100vw - 16px));
}

.nmtg-column-reset {
    display: block;
    width: 100%;
    text-align: left;
    border: 0;
    background: transparent;
    font: inherit;
    font-size: 12px;
    font-weight: 700;
    color: #2563eb;
    padding: 9px 12px;
    cursor: pointer;
    border-bottom: 1px solid var(--dvv-border);
}

.nmtg-column-resize {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: 7px;
    cursor: col-resize;
    touch-action: none;
    z-index: 2;
}

.nmtg-column-resize:hover {
    background: #93c5fd;
}

.erp-grid th {
    position: sticky;
    top: 0;
}

.nmtg-drop-left {
    box-shadow: inset 3px 0 #2563eb;
}

.nmtg-drop-right {
    box-shadow: inset -3px 0 #2563eb;
}


.nmtg-oee-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 9px;
    padding: 8px;
    background: var(--dvv-surface);
    border: 1px solid var(--dvv-border);
    border-radius: 8px;
}

.nmtg-oee-search {
    position: relative;
    min-width: 0;
    max-width: 620px;
    flex: 1;
    display: flex;
    align-items: center;
}

.nmtg-oee-search > .pi-search {
    position: absolute;
    left: 10px;
    color: var(--dvv-muted);
    font-size: 16px;
    pointer-events: none;
}

.nmtg-oee-search input {
    box-sizing: border-box;
    width: 100%;
    height: 40px;
    padding: 0 32px;
    border: 1px solid var(--dvv-border-strong);
    border-radius: 6px;
    background: var(--dvv-input-bg);
    color: var(--dvv-text);
    font-family: inherit;
    font-size: 15.5px;
    outline: none;
}

.nmtg-oee-search input:focus {
    border-color: var(--dvv-blue);
}

.nmtg-oee-search input::placeholder {
    color: var(--dvv-muted);
}

.nmtg-oee-clear {
    position: absolute;
    right: 7px;
    width: 25px;
    height: 25px;
    border: 0;
    background: transparent;
    color: var(--dvv-muted);
    cursor: pointer;
}

.nmtg-oee-toolbar-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    flex-wrap: wrap;
    margin-left: auto;
}

.nmtg-standard-table .nmtg-page-size {
    width: 100px;
    min-width: 100px;
    flex-shrink: 0;
}

.nmtg-page-size :deep(.p-select-label) {
    padding-inline: 10px;
}

@media (max-width: 600px) {
    .nmtg-oee-toolbar {
        flex-wrap: wrap;
    }

    .nmtg-oee-search {
        flex-basis: 100%;
        max-width: none;
    }
}


.nmtg-scroll-frame {
    position: relative;
    min-width: 0;
}

.nmtg-scroll-arrow {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    width: 34px;
    height: 52px;
    z-index: 8;
    display: grid;
    place-items: center;
    background: var(--dvv-surface, #fff);
    color: var(--dvv-text-2, #35475a);
    border: 1px solid var(--dvv-border, #e2e6ea);
    border-radius: 10px;
    box-shadow: 0 3px 12px rgba(0,0,0,.10);
    cursor: pointer;
}

.nmtg-scroll-arrow i {
    font-size: 18px;
}

.nmtg-scroll-left {
    left: 6px;
}

.nmtg-scroll-right {
    right: 6px;
}

.nmtg-standard-table .erp-grid th.nmtg-pinned-right {
    position: sticky;
    top: 0;
    right: 0;
    z-index: 6;
    background: var(--dvv-surface-soft, #f7f9fb);
}

.nmtg-standard-table .erp-grid td.nmtg-pinned-right {
    position: sticky;
    right: 0;
    z-index: 3;
    background: var(--nmtg-pinned-bg, var(--dvv-surface, #fff));
    box-shadow: -2px 0 4px rgba(0,0,0,.04);
}

.nmtg-standard-table .erp-grid tr:hover td.nmtg-pinned-right {
    background: var(--nmtg-pinned-hover, var(--dvv-surface-hover, #f2f6fa));
}



@media (max-width: 768px) {

    .nmtg-mobile-compact .erp-grid {
        width: 100% !important;
        min-width: 100% !important;
        table-layout: fixed !important;
    }

    .nmtg-mobile-compact .erp-grid th,
    .nmtg-mobile-compact .erp-grid td {
        box-sizing: border-box;
        min-width: 0 !important;
    }

    .nmtg-mobile-compact .nmtg-actions {
        display: flex;
        justify-content: center;
        align-items: center;
    }

    .nmtg-mobile-compact .nmtg-scroll-arrow {
        display: none !important;
    }
}



.erp-grid th.nmtg-pinned-left {
    background: var(--dvv-surface-soft);
    box-shadow: 2px 0 4px rgba(0,0,0,.05);
}

.erp-grid td.nmtg-pinned-left {
    background: var(--dvv-surface);
    box-shadow: 2px 0 4px rgba(0,0,0,.05);
}

.erp-grid tr:hover td.nmtg-pinned-left {
    background: var(--dvv-surface-hover);
}

</style>