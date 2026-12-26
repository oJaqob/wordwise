import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { version } from "./package.json";

export default defineConfig({
  base: "./",
  plugins: [tailwindcss()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: { target: "es2022", rollupOptions: { input: "taskpane.html" } },
  server: { port: 3000 },
});
