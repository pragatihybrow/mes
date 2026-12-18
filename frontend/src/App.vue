<script setup>
import { ref, onMounted } from "vue";
import { call, currentUser } from "./api";

const counts = ref({});
const shown = [
  ["MES Process", "Processes"],
  ["MES Item", "Items"],
  ["MES Item Process Route", "Routes"],
  ["MES Item Process Route Step", "Route Steps"],
  ["MES Job Card", "Job Cards"],
];

onMounted(async () => {
  try {
    counts.value = await call("counts");
  } catch (e) {
    counts.value = {};
  }
});
</script>

<template>
  <div class="shell">
    <div class="topbar">
      <h1>NMTG MES</h1>
      <div class="who">{{ currentUser }}</div>
    </div>

    <div class="counts">
      <div v-for="[key, label] in shown" :key="key" class="count-card">
        <div class="n">{{ (counts[key] ?? 0).toLocaleString() }}</div>
        <div class="l">{{ label }}</div>
      </div>
    </div>

    <div class="content">
      <router-view />
    </div>
  </div>
</template>
