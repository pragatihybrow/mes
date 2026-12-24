import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

import { fileURLToPath } from "url";
import { dirname, resolve } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export default defineConfig({

    plugins: [vue()],

    base: "/assets/mes/jms/vue/cutting/",

    build: {

        outDir: resolve(__dirname, "../../mes/public/jms/vue/cutting"),

        emptyOutDir: true,

        cssCodeSplit: false,

        rollupOptions: {

            input: resolve(__dirname, "src/cutting/main.js"),

            output: {

                entryFileNames: "cutting.js",

                chunkFileNames: "assets/[name]-[hash].js",

                assetFileNames: function (assetInfo) {
                    const name = assetInfo.name || "";
                    if (name.endsWith(".css")) {
                        return "cutting.css";
                    }
                    return "assets/[name]-[hash][extname]";
                }
            }
        }
    }
});
