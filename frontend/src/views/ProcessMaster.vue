<script setup>
import { ref, onMounted } from "vue";
import DataTable from "primevue/datatable";
import Column from "primevue/column";
import InputText from "primevue/inputtext";
import Dialog from "primevue/dialog";
import { call } from "../api";

const rows = ref([]);
const total = ref(0);
const loading = ref(false);
const search = ref("");
const first = ref(0);
const perPage = ref(25);

const detailOpen = ref(false);
const detail = ref(null);
const detailLoading = ref(false);
const error = ref("");

let timer = null;

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const res = await call("routes", {
      search: search.value,
      start: first.value,
      page_length: perPage.value,
    });
    rows.value = res.rows;
    total.value = res.total;
  } catch (e) {
    error.value = String(e.message || e);
  } finally {
    loading.value = false;
  }
}

function onPage(e) {
  first.value = e.first;
  perPage.value = e.rows;
  load();
}

function onSearch() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    first.value = 0;
    load();
  }, 300);
}

async function openDetail(event) {
  detailOpen.value = true;
  detailLoading.value = true;
  detail.value = null;
  try {
    detail.value = await call("route_detail", { name: event.data.name });
  } catch (e) {
    error.value = String(e.message || e);
  } finally {
    detailLoading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="panel">
    <div class="panel-head">
      <h2>Item Process Routes</h2>
      <InputText
        v-model="search"
        @input="onSearch"
        placeholder="Search item code or description"
        style="width: 320px"
      />
    </div>

    <p v-if="error" style="color:#b91c1c">{{ error }}</p>

    <DataTable
      :value="rows"
      :loading="loading"
      lazy
      paginator
      :rows="perPage"
      :first="first"
      :totalRecords="total"
      :rowsPerPageOptions="[25, 50, 100]"
      @page="onPage"
      @row-click="openDetail"
      selectionMode="single"
      dataKey="name"
      size="small"
      stripedRows
    >
      <Column field="item" header="Item Code" style="width: 200px" />
      <Column field="item_description" header="Description" />
      <Column field="num_steps" header="Steps" style="width: 90px" />
    </DataTable>
  </div>

  <Dialog
    v-model:visible="detailOpen"
    modal
    :style="{ width: '520px' }"
    :header="detail ? detail.item : 'Route'"
  >
    <p v-if="detailLoading">Loading…</p>
    <template v-else-if="detail">
      <p style="color:#6b7280; margin-top:0">{{ detail.item_description }}</p>
      <div v-for="s in detail.steps" :key="s.step_no" class="step-row">
        <div class="step-no">{{ s.step_no }}</div>
        <div>{{ s.process }}</div>
      </div>
      <p v-if="!detail.steps.length" style="color:#6b7280">No steps recorded.</p>
    </template>
  </Dialog>
</template>
