import { createRouter, createWebHistory } from "vue-router";
import ProcessMaster from "./views/ProcessMaster.vue";

export default createRouter({
  history: createWebHistory("/mes-app"),
  routes: [
    { path: "/", redirect: "/process-master" },
    { path: "/process-master", name: "process-master", component: ProcessMaster },
  ],
});
