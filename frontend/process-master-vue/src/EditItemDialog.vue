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

const routeSteps = ref([]);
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
    routeSteps.value = (it.processes || []).map((p) => p.process_name);
    remark.value = "";
    error.value = "";
    loadProcesses();
  },
  { immediate: true }
);

function addStep() {
  routeSteps.value.push("");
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
  const processes = routeSteps.value.map((s) => (s || "").trim()).filter(Boolean);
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
        <div v-for="(step, i) in routeSteps" :key="i" class="pmv-step-row">
          <span class="pmv-step-no">{{ i + 1 }}</span>
          <Select
            v-model="routeSteps[i]"
            :options="processOptions"
            editable
            placeholder="Select or type a process"
            class="pmv-step-select"
          />
          <Button icon="pi pi-arrow-up" text rounded :disabled="i === 0"
                  @click="moveStep(i, -1)" aria-label="Move up" />
          <Button icon="pi pi-arrow-down" text rounded
                  :disabled="i === routeSteps.length - 1"
                  @click="moveStep(i, 1)" aria-label="Move down" />
          <Button icon="pi pi-times" text rounded severity="danger"
                  @click="removeStep(i)" aria-label="Remove" />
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
      <Button label="Save Changes" icon="pi pi-check" :loading="saving" @click="save" />
    </template>
  </Dialog>
</template>

<style scoped>
.pmv-edit-error { margin-bottom: 12px; }
.pmv-edit-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px 16px;
}
.pmv-edit-wide { grid-column: 1 / -1; }
.pmv-edit-field { display: flex; flex-direction: column; gap: 5px; }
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
.pmv-step-row { display: flex; align-items: center; gap: 8px; }
.pmv-step-no {
  width: 26px; height: 26px; flex: none;
  display: flex; align-items: center; justify-content: center;
  border-radius: 6px; background: #eef2f7;
  font-size: 12px; font-weight: 600; color: #334155;
}
.pmv-step-select { flex: 1; }
.pmv-step-empty { margin: 0; color: #64748b; font-size: 13px; }
</style>
