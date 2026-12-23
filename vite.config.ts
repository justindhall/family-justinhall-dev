import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

export default defineConfig({
  plugins: [react()],
  base: "./",
  resolve: {
    alias: {
      "@": resolve(__dirname, "src"),
    },
  },
  build: {
    // Sourcemaps embed Leaflet asset names like my-icon@2x.png that trip the
    // privacy email-pattern scan on dist/. Keep production output clean.
    sourcemap: false,
    assetsInlineLimit: 0,
  },
  publicDir: "public",
});
