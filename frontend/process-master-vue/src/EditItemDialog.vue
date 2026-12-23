<script setup>
/*
 * Edit Item / Process.
 *
 * Mirrors the classic page2 dialog field for field, so the Vue page and the
 * classic page behave the same. Talks to the ported endpoints through the
 * JMS fetch bridge, so the URLs are the original Flask ones.
 */
import { computed, ref, watch } from "vue";

import Button from "primevue/button";
import Dialog from "primevue/dialog";
import InputText from "primevue/inputtext";
import Message from "primevue/message";
import MultiSelect from "primevue/multiselect";
import Select from "primevue/select";
import Textarea from "primevue/textarea";

const props = defineProps({
  visible: { type: Boolean, default: false },
  item: { type: Object, default: null },
});

const emit = defineEmits(["update:visible", "saved"]);

const ITEM_TYPES = [
  { label: "Assembly", value: "ASSEMBLY" },
  { label: "Part", value: "PART" },
  { label: "Raw Material", value: "RAW_MATERIAL" },
];

const MAKE_BUY = [
  { label: "Not set", value: "" },
  { label: "A - Make", value: "A" },
  { label: "I - Buy", value: "I" },
];

const form = ref({
  item_code: "",
  item_description: "",
  item_type: "PART",
  make_default: "",
  material: "",
  size: "",
  part_name: "",
});

const DETAIL_FIELDS = [
  { key: "time_in_mins", label: "Operation Time (min)", type: "number" },
  { key: "setup_minutes", label: "Setup (min)", type: "number" },
  { key: "cycle_seconds", label: "Cycle (sec)", type: "number" },
  { key: "load_unload_seconds", label: "Load / Unload (sec)", type: "number" },
  { key: "inspection_every_pcs", label: "Inspect Every (pcs)", type: "number" },
  { key: "inspection_every_min", label: "Inspect Every (min)", type: "number" },
  { key: "tool_change_every_pcs", label: "Tool Change Every (pcs)", type: "number" },
  { key: "tool_change_every_min", label: "Tool Change Every (min)", type: "number" },
  { key: "fixture", label: "Fixture", type: "text" },
  { key: "plan_with", label: "Plan With", type: "text" },
];

function blankValues() {
  return Object.fromEntries(DETAIL_FIELDS.map((f) => [f.key, ""]));
}

let nextId = 0;

function newStep(name = "") {
  return {
    id: ++nextId,
    name,
    loadedName: name,
    loaded: blankValues(),
    values: blankValues(),
    loadedMachines: blankMachines(),
    machines: blankMachines(),
    open: false,
  };
}

function blankMachines() {
  return { main: "", alternates: [] };
}

function copyMachines(m) {
  return { main: m.main, alternates: [...m.alternates] };
}

async function loadMachineOptions() {
  if (machineOptions.value.length) return;
  try {
    const data = await call("/api/shop/machines");
    machineOptions.value = (data.machines || []).map((m) => ({
      value: m.machine_no,
      label: m.machine_name && m.machine_name !== m.machine_no
        ? m.machine_no + " - " + m.machine_name
        : m.machine_no,
    }));
  } catch (e) {
    error.value = "Machines could not be loaded: " + String(e.message || e);
  }
}

/* Machines are stored by step number, so a route change resends them all. */
function machinesToSave(steps) {
  if (!detailsLoaded.value) return undefined;
  const route = steps.map((s) => s.name.trim());
  const changed =
    JSON.stringify(route) !== JSON.stringify(loadedRoute.value) ||
    steps.some((s) => JSON.stringify(s.machines) !== JSON.stringify(s.loadedMachines));
  if (!changed) return undefined;
  return steps.map((s) => ({
    main: s.machines.main || "",
    alternates: s.machines.alternates,
  }));
}

/* Saved values belong to one operation. A different operation starts blank. */
function onNameChange(step) {
  const saved = step.name === step.loadedName ? step.loaded : blankValues();
  step.values = { ...saved };
  step.machines = copyMachines(
    step.name === step.loadedName ? step.loadedMachines : blankMachines());
}

function changedDetails(step) {
  const base = step.name === step.loadedName ? step.loaded : blankValues();
  const out = {};
  for (const f of DETAIL_FIELDS) {
    const value = String(step.values[f.key] ?? "").trim();
    if (value !== String(base[f.key])) out[f.key] = value;
  }
  return out;
}

async function loadDetails(itemCode) {
  detailsLoading.value = true;
  detailsLoaded.value = false;
  const steps = routeSteps.value;
  try {
    const data = await call("/api/shop/step_times/" + encodeURIComponent(itemCode));
    (data.steps || []).forEach((saved, i) => {
      const step = steps[i];
      if (!step) return;
      const values = blankValues();
      for (const f of DETAIL_FIELDS) {
        values[f.key] = String(saved[f.key] || "");
      }
      step.loaded = values;
      step.values = { ...values };

      const rows = saved.machines || [];
      const main = rows.find((m) => m.is_main);
      const machines = {
        main: main ? main.machine : rows.length ? "" : saved.workstation || "",
        alternates: rows.filter((m) => !m.is_main).map((m) => m.machine),
      };
      step.loadedMachines = machines;
      step.machines = copyMachines(machines);
    });
    detailsLoaded.value = true;
  } catch (e) {
    error.value = "Operation details could not be loaded: " + String(e.message || e);
  } finally {
    detailsLoading.value = false;
  }
}

const routeSteps = ref([]);
const detailsLoading = ref(false);
const detailsLoaded = ref(false);
const loadedRoute = ref([]);
const machineOptions = ref([]);
const remark = ref("");
const processOptions = ref([]);
const saving = ref(false);
const error = ref("");

const open = computed({
  get: () => props.visible,
  set: (v) => emit("update:visible", v),
});

async function call(path, options) {
  const res = await fetch(path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    ...(options || {}),
  });
  let body = null;
  try {
    body = await res.json();
  } catch (e) {
    throw new Error("Server returned a non-JSON response (HTTP " + res.status + ")");
  }
  if (!res.ok || (body && body.success === false)) {
    throw new Error((body && (body.error || body.message)) || "HTTP " + res.status);
  }
  return body;
}

async function loadProcesses() {
  if (processOptions.value.length) return;
  try {
    const data = await call("/api/bom/processes");
    processOptions.value = (data.processes || []).map((p) => p.process_name);
  } catch (e) {
    processOptions.value = [];
  }
}

watch(
  () => [props.visible, props.item],
  () => {
    if (!props.visible || !props.item) return;
    const it = props.item;
    form.value = {
      item_code: it.item_code || "",
      item_description: it.item_description || "",
      item_type: it.item_type || "PART",
      make_default: it.make_default || "",
      material: it.material || "",
      size: it.size || "",
      part_name: it.part_name || "",
    };
    routeSteps.value = (it.processes || []).map((p) => newStep(p.process_name));
    loadedRoute.value = routeSteps.value.map((s) => s.name);
    remark.value = "";
    error.value = "";
    loadMachineOptions();
    loadProcesses();
    loadDetails(form.value.item_code);
  },
  { immediate: true }
);

function addStep() {
  routeSteps.value.push({ ...newStep(), open: true });
}

function removeStep(i) {
  routeSteps.value.splice(i, 1);
}

function moveStep(i, delta) {
  const j = i + delta;
  if (j < 0 || j >= routeSteps.value.length) return;
  const copy = routeSteps.value.slice();
  const tmp = copy[i];
  copy[i] = copy[j];
  copy[j] = tmp;
  routeSteps.value = copy;
}

async function save() {
  error.value = "";

  if (!remark.value.trim()) {
    error.value = "Remark / reason for change is required.";
    return;
  }
  const steps = routeSteps.value.filter((s) => (s.name || "").trim());
  const processes = steps.map((s) => s.name.trim());
  if (!processes.length) {
    error.value = "A nonempty Process Master route is required.";
    return;
  }

  const { item_code, ...fields } = form.value;

  saving.value = true;
  try {
    const data = await call(
      "/api/bom/item/" + encodeURIComponent(form.value.item_code),
      {
        method: "PUT",
        body: JSON.stringify({
          ...fields,
          processes,
          operation_details: steps.map(changedDetails),
          step_machines: machinesToSave(steps),
          change_remark: remark.value.trim(),
        }),
      }
    );
    emit("saved", data);
    open.value = false;
  } catch (e) {
    error.value = String(e.message || e);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Dialog
    v-model:visible="open"
    modal
    header="Edit Item / Process"
    :style="{ width: '720px' }"
    :closable="!saving"
  >
    <Message v-if="error" severity="error" :closable="false" class="pmv-edit-error">
      {{ error }}
    </Message>

    <div class="pmv-edit-grid">
      <div class="pmv-edit-field">
        <label>Item Code</label>
        <InputText v-model="form.item_code" disabled />
      </div>
      <div class="pmv-edit-field">
        <label>Description <span class="pmv-req">*</span></label>
        <InputText v-model="form.item_description" />
      </div>
      <div class="pmv-edit-field">
        <label>Item Type</label>
        <Select v-model="form.item_type" :options="ITEM_TYPES"
                optionLabel="label" optionValue="value" />
      </div>
      <div class="pmv-edit-field">
        <label>Make/Buy</label>
        <Select v-model="form.make_default" :options="MAKE_BUY"
                optionLabel="label" optionValue="value" placeholder="Not set" />
      </div>
      <div class="pmv-edit-field">
        <label>Material</label>
        <InputText v-model="form.material" />
      </div>
      <div class="pmv-edit-field">
        <label>Size</label>
        <InputText v-model="form.size" />
      </div>
      <div class="pmv-edit-field pmv-edit-wide">
        <label>Part Name</label>
        <InputText v-model="form.part_name" />
      </div>
    </div>

    <div class="pmv-edit-section">
      <label>Process Routing</label>
      <div class="pmv-step-list">
        <div v-for="(step, i) in routeSteps" :key="step.id" class="pmv-step-card">
          <div class="pmv-step-row">
            <Button :icon="step.open ? 'pi pi-chevron-down' : 'pi pi-chevron-right'"
                    text rounded severity="secondary"
                    @click="step.open = !step.open"
                    :aria-expanded="step.open" aria-label="Operation details" />
            <span class="pmv-step-no">{{ i + 1 }}</span>
            <Select
              v-model="step.name"
              :options="processOptions"
              editable
              placeholder="Select or type a process"
              class="pmv-step-select"
              @update:modelValue="onNameChange(step)"
            />
            <Button icon="pi pi-arrow-up" text rounded :disabled="i === 0"
                    @click="moveStep(i, -1)" aria-label="Move up" />
            <Button icon="pi pi-arrow-down" text rounded
                    :disabled="i === routeSteps.length - 1"
                    @click="moveStep(i, 1)" aria-label="Move down" />
            <Button icon="pi pi-times" text rounded severity="danger"
                    @click="removeStep(i)" aria-label="Remove" />
          </div>
          <div v-if="step.open" class="pmv-edit-grid pmv-step-fields">
            <div class="pmv-edit-field">
              <label>Machine</label>
              <Select v-model="step.machines.main" :options="machineOptions"
                      optionLabel="label" optionValue="value" filter showClear
                      placeholder="Select machine" :disabled="detailsLoading"
                      @update:modelValue="step.machines.alternates =
                        step.machines.alternates.filter((m) => m !== $event)" />
            </div>
            <div class="pmv-edit-field">
              <label>Alternate Machines</label>
              <MultiSelect v-model="step.machines.alternates"
                           :options="machineOptions.filter((o) => o.value !== step.machines.main)"
                           optionLabel="label" optionValue="value" filter
                           display="chip" placeholder="Select alternates"
                           :disabled="detailsLoading" />
            </div>
            <div v-for="f in DETAIL_FIELDS" :key="f.key" class="pmv-edit-field">
              <label>{{ f.label }}</label>
              <InputText v-model="step.values[f.key]" :type="f.type"
                         :min="f.type === 'number' ? 0 : undefined"
                         :disabled="detailsLoading" />
            </div>
          </div>
        </div>
        <p v-if="!routeSteps.length" class="pmv-step-empty">No process steps.</p>
      </div>
      <Button icon="pi pi-plus" label="Add Process" text @click="addStep" />
    </div>

    <div class="pmv-edit-section">
      <label>Remark / Reason for Change <span class="pmv-req">*</span></label>
      <Textarea v-model="remark" rows="3" autoResize style="width: 100%" />
    </div>

    <template #footer>
      <Button label="Cancel" severity="secondary" text :disabled="saving"
              @click="open = false" />
      <Button label="Save Changes" icon="pi pi-check" :loading="saving"
              :disabled="detailsLoading" @click="save" />
    </template>
  </Dialog>
</template>

<style scoped>
.pmv-edit-error { margin-bottom: 12px; }
.pmv-edit-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 12px 16px;
}
.pmv-edit-wide { grid-column: 1 / -1; }
.pmv-edit-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.pmv-edit-field :deep(.p-multiselect) { width: 100%; min-width: 0; }
.pmv-edit-field :deep(.p-multiselect-label) { flex-wrap: wrap; white-space: normal; }
.pmv-edit-field label,
.pmv-edit-section > label {
  font-size: 12px;
  font-weight: 600;
  color: #475569;
}
.pmv-req { color: #dc2626; }
.pmv-edit-section { margin-top: 18px; display: flex; flex-direction: column; gap: 8px; }
.pmv-step-list {
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.pmv-step-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px; }
.pmv-step-row { display: flex; align-items: center; gap: 8px; }
.pmv-step-fields { padding: 10px 6px 4px; }
.pmv-step-fields :deep(input) { width: 100%; min-width: 0; }
.pmv-step-no {
  width: 26px; height: 26px; flex: none;
  display: flex; align-items: center; justify-content: center;
  border-radius: 6px; background: #eef2f7;
  font-size: 12px; font-weight: 600; color: #334155;
}
.pmv-step-select { flex: 1; }
.pmv-step-empty { margin: 0; color: #64748b; font-size: 13px; }
</style>
