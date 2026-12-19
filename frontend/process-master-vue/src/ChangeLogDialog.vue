<script setup>
/*
 * Change history for one Process Master item.
 *
 * Reads /api/bom/item/<code>/changes. Each save writes two audit rows, one
 * UPDATE_ITEM and one CENTRAL_ROUTE_SYNC_V1, so entries with the same
 * timestamp, author and remark are merged into one.
 */
import { computed, ref, watch } from "vue";

import Button from "primevue/button";
import Dialog from "primevue/dialog";
import Message from "primevue/message";
import ProgressSpinner from "primevue/progressspinner";

const props = defineProps({
  visible: { type: Boolean, default: false },
  itemCode: { type: String, default: "" },
});

const emit = defineEmits(["update:visible"]);

const FIELDS = [
  ["item_description", "Description"],
  ["item_type", "Item Type"],
  ["make_default", "Make/Buy"],
  ["material", "Material"],
  ["size", "Size"],
  ["part_name", "Part Name"],
];

const loading = ref(false);
const error = ref("");
const entries = ref([]);

const open = computed({
  get: () => props.visible,
  set: (v) => emit("update:visible", v),
});

function routeOf(data) {
  if (!data) return null;
  if (Array.isArray(data.route)) return data.route;
  if (Array.isArray(data.processes)) {
    return data.processes.map((p) => p.process_name);
  }
  return null;
}

function sameRoute(a, b) {
  if (!a || !b) return false;
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function build(rows) {
  const groups = new Map();

  for (const row of rows) {
    const k = [row.changed_at, row.changed_by, row.change_remark].join("|");
    if (!groups.has(k)) {
      groups.set(k, {
        when: row.changed_at,
        who: row.changed_by || "Unknown",
        remark: row.change_remark || "",
        fields: [],
        routeBefore: null,
        routeAfter: null,
        actions: new Set(),
      });
    }
    const g = groups.get(k);
    g.actions.add(row.action_type);

    const before = routeOf(row.old_data);
    const after = routeOf(row.new_data);
    if (before || after) {
      if (row.action_type === "CENTRAL_ROUTE_SYNC_V1" || g.routeBefore === null) {
        g.routeBefore = before || [];
        g.routeAfter = after || [];
      }
    }

    if (row.action_type === "UPDATE_ITEM" && row.old_data && row.new_data) {
      for (const [key, label] of FIELDS) {
        const o = row.old_data[key] == null ? "" : String(row.old_data[key]);
        const n = row.new_data[key] == null ? "" : String(row.new_data[key]);
        if (o !== n) g.fields.push({ label, from: o, to: n });
      }
    }
  }

  return Array.from(groups.values()).map((g) => ({
    ...g,
    routeChanged: !sameRoute(g.routeBefore, g.routeAfter),
    isNew: g.actions.has("CENTRAL_ROUTE_SYNC_V1") && !g.actions.has("UPDATE_ITEM"),
  }));
}

async function load() {
  if (!props.itemCode) return;
  loading.value = true;
  error.value = "";
  entries.value = [];
  try {
    const res = await fetch(
      "/api/bom/item/" + encodeURIComponent(props.itemCode) + "/changes",
      { credentials: "same-origin", headers: { Accept: "application/json" } }
    );
    const data = await res.json();
    if (!res.ok || data.success === false) {
      throw new Error(data.error || "HTTP " + res.status);
    }
    entries.value = build(data.changes || []);
  } catch (e) {
    error.value = String(e.message || e);
  } finally {
    loading.value = false;
  }
}

watch(
  () => [props.visible, props.itemCode],
  () => {
    if (props.visible) load();
  },
  { immediate: true }
);
</script>

<template>
  <Dialog
    v-model:visible="open"
    modal
    :header="'Change History' + (itemCode ? ' - ' + itemCode : '')"
    :style="{ width: '760px' }"
  >
    <div v-if="loading" class="pmv-log-loading">
      <ProgressSpinner style="width: 30px; height: 30px" />
      <span>Loading history...</span>
    </div>

    <Message v-else-if="error" severity="error" :closable="false">{{ error }}</Message>

    <p v-else-if="!entries.length" class="pmv-log-empty">
      No changes recorded for this item yet.
    </p>

    <div v-else class="pmv-log">
      <div v-for="(e, i) in entries" :key="i" class="pmv-log-entry">
        <div class="pmv-log-head">
          <strong>{{ e.who }}</strong>
          <span class="pmv-log-when">{{ e.when }}</span>
        </div>

        <p v-if="e.remark" class="pmv-log-remark">{{ e.remark }}</p>

        <ul v-if="e.fields.length" class="pmv-log-fields">
          <li v-for="(f, j) in e.fields" :key="j">
            <span class="pmv-log-label">{{ f.label }}</span>
            <span class="pmv-log-old">{{ f.from || "empty" }}</span>
            <i class="pi pi-arrow-right" aria-hidden="true"></i>
            <span class="pmv-log-new">{{ f.to || "empty" }}</span>
          </li>
        </ul>

        <div v-if="e.routeChanged" class="pmv-log-route">
          <div>
            <span class="pmv-log-label">Route before</span>
            <span v-if="!(e.routeBefore || []).length" class="pmv-log-none">none</span>
            <span v-for="(p, k) in e.routeBefore" :key="'b' + k" class="pmv-chip pmv-chip-old">
              {{ k + 1 }}. {{ p }}
            </span>
          </div>
          <div>
            <span class="pmv-log-label">Route after</span>
            <span v-if="!(e.routeAfter || []).length" class="pmv-log-none">none</span>
            <span v-for="(p, k) in e.routeAfter" :key="'a' + k" class="pmv-chip pmv-chip-new">
              {{ k + 1 }}. {{ p }}
            </span>
          </div>
        </div>

        <p v-if="!e.fields.length && !e.routeChanged" class="pmv-log-none">
          Saved with no field or route change.
        </p>
      </div>
    </div>

    <template #footer>
      <Button label="Refresh" icon="pi pi-refresh" text @click="load" />
      <Button label="Close" severity="secondary" @click="open = false" />
    </template>
  </Dialog>
</template>

<style scoped>
.pmv-log-loading { display: flex; align-items: center; gap: 10px; color: #475569; }
.pmv-log-empty, .pmv-log-none { color: #64748b; font-size: 13px; margin: 4px 0 0; }
.pmv-log { display: flex; flex-direction: column; gap: 14px; max-height: 60vh; overflow: auto; }
.pmv-log-entry {
  border: 1px solid #e2e8f0;
  border-left: 3px solid #1f4e79;
  border-radius: 8px;
  padding: 12px 14px;
}
.pmv-log-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
.pmv-log-when { font-size: 12px; color: #64748b; }
.pmv-log-remark { margin: 6px 0 10px; font-size: 13px; color: #334155; font-style: italic; }
.pmv-log-fields { list-style: none; margin: 0 0 10px; padding: 0; display: flex; flex-direction: column; gap: 5px; }
.pmv-log-fields li { display: flex; align-items: center; gap: 8px; font-size: 13px; flex-wrap: wrap; }
.pmv-log-label {
  font-size: 11px; font-weight: 700; text-transform: uppercase;
  letter-spacing: .4px; color: #64748b; min-width: 96px;
}
.pmv-log-old { color: #b91c1c; text-decoration: line-through; }
.pmv-log-new { color: #15803d; font-weight: 600; }
.pmv-log-route { display: flex; flex-direction: column; gap: 8px; }
.pmv-log-route > div { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.pmv-chip { font-size: 12px; border-radius: 999px; padding: 2px 10px; border: 1px solid transparent; }
.pmv-chip-old { background: #fef2f2; color: #991b1b; border-color: #fecaca; }
.pmv-chip-new { background: #f0fdf4; color: #166534; border-color: #bbf7d0; }
</style>
