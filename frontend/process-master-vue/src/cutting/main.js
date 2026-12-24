import { createApp } from "vue";
import PrimeVue from "primevue/config";
import Aura from "@primeuix/themes/aura";

import App from "./App.vue";
import "primeicons/primeicons.css";
import "./style.css";

const host = document.getElementById("cutting-vue");

if (host) {
    const app = createApp(App);

    app.use(PrimeVue, {
        theme: {
            preset: Aura,
            options: { darkModeSelector: ".jms-dark-theme" }
        }
    });

    app.mount(host);
}
