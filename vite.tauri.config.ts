import { defineConfig } from "@lovable.dev/vite-tanstack-config";

/** Static SPA build used by Tauri; keep the regular vite.config.ts for web/Nitro deploys. */
export default defineConfig({
  tanstackStart: {
    server: { entry: "server" },
    spa: {
      enabled: true,
      prerender: {
        outputPath: "/index.html",
      },
    },
  },
  nitro: false,
});
